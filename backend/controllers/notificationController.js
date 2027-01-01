const notificationRepository = require('../repositories/notificationRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');
const gmailService = require('../services/gmailService');
const spamFilter = require('../services/spamFilter');
const whatsappService = require('../services/whatsappService');
const whatsappWebService = require('../services/whatsappWebService');
const telegramService = require('../services/telegramService');
const { deliverAlertWithFallback } = require('../services/emailProcessor');
const { AppError } = require('../middleware/errorHandler');

const VALID_STATUSES = ['pending', 'sent', 'delivered', 'read', 'failed', 'skipped', 'held'];
const TEST_ALERT_COOLDOWN_MS = 60 * 1000;
const lastTestAlertByUserId = new Map();
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const FORMULA_PREFIX_REGEX = /^\s*[=+\-@\t\r]/;

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatCsvTimestamp(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
}

function buildNotificationsCsv(rows) {
  const header = [
    'ID',
    'Email ID',
    'Sender',
    'Subject',
    'Match Reason',
    'Status',
    'WhatsApp Message ID',
    'Sent At'
  ].join(',');

  const lines = rows.map((row) =>
    [
      row.id,
      row.emailId,
      row.sender,
      row.subject,
      row.matchReason || '',
      row.status,
      row.waMessageId || '',
      formatCsvTimestamp(row.sentAt)
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}

function parseDateBound(raw, isEnd) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const text = String(raw).trim();
  let date;
  if (DATE_ONLY_REGEX.test(text)) {
    date = new Date(`${text}${isEnd ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`);
  } else {
    date = new Date(text);
  }
  if (Number.isNaN(date.getTime())) {
    throw new AppError(
      `Invalid ${isEnd ? 'to' : 'from'} date. Use YYYY-MM-DD or ISO-8601 format.`,
      400
    );
  }
  return date;
}

async function exportNotifications(req, res) {
  const { status, from, to } = req.query || {};

  if (status && !VALID_STATUSES.includes(String(status))) {
    throw new AppError(
      `Invalid status filter. Expected one of: ${VALID_STATUSES.join(', ')}.`,
      400
    );
  }

  const fromDate = parseDateBound(from, false);
  const toDate = parseDateBound(to, true);
  if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
    throw new AppError('"from" date cannot be after "to" date.', 400);
  }

  const rows = await notificationRepository.findAllForExport(req.user.id, {
    status: status ? String(status) : undefined,
    fromDate,
    toDate
  });

  const csv = buildNotificationsCsv(rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="mail2whatsapp-notifications.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(csv);
}

function resetTestAlertRateLimit() {
  lastTestAlertByUserId.clear();
}

async function listNotifications(req, res) {
  const { status, limit = '50', offset = '0' } = req.query || {};

  if (status && !VALID_STATUSES.includes(String(status))) {
    throw new AppError(
      `Invalid status filter. Expected one of: ${VALID_STATUSES.join(', ')}.`,
      400
    );
  }

  const result = await notificationRepository.findByUserId(req.user.id, {
    status: status ? String(status) : undefined,
    limit,
    offset
  });

  res.status(200).json({
    success: true,
    data: result
  });
}

async function sendTestAlert(req, res) {
  const personalConnected = whatsappWebService.isConnected(req.user.id);
  if (!personalConnected && !req.user.whatsappNumber) {
    throw new AppError('Connect Personal WhatsApp or add a WhatsApp number in Settings first.', 400);
  }

  const now = Date.now();
  const lastSentAt = lastTestAlertByUserId.get(req.user.id);
  if (lastSentAt && now - lastSentAt < TEST_ALERT_COOLDOWN_MS) {
    const waitSec = Math.ceil((TEST_ALERT_COOLDOWN_MS - (now - lastSentAt)) / 1000);
    throw new AppError(`Test alert rate limit: wait ${waitSec}s before trying again.`, 429);
  }

  const testPayload = {
    sender: 'Mail2WhatsApp',
    subject: 'Test WhatsApp Alert',
    body: 'Your WhatsApp notification setup is active.',
    receivedAt: new Date(now).toISOString()
  };

  let delivery = personalConnected
    ? await whatsappWebService.sendPersonalAlert(req.user.id, testPayload)
    : null;
  if (!delivery || !delivery.success) {
    if (req.user.whatsappNumber) {
      delivery = await whatsappService.sendAlert(req.user.whatsappNumber, testPayload);
    }
  }

  if (!delivery || !delivery.success) {
    throw new AppError((delivery && delivery.error) || 'Failed to send test WhatsApp alert.', 502);
  }

  lastTestAlertByUserId.set(req.user.id, now);

  res.status(200).json({
    success: true,
    data: {
      sent: true,
      waMessageId: delivery.waMessageId
    }
  });
}

async function retryNotification(req, res) {
  const notificationId = Number(req.params.id);
  if (!Number.isInteger(notificationId) || notificationId <= 0) {
    throw new AppError('Invalid notification ID.', 400);
  }

  const existing = await notificationRepository.findByIdForUser(notificationId, req.user.id);
  if (!existing) {
    throw new AppError('Notification not found.', 404);
  }

  if (existing.status !== 'failed') {
    throw new AppError('Only failed notifications can be retried.', 400);
  }

  if (!req.user.whatsappNumber) {
    throw new AppError('WhatsApp number is not configured.', 400);
  }

  const tokenRecord = await gmailTokenRepository.findByUserId(req.user.id);
  if (!tokenRecord || !tokenRecord.refreshToken) {
    throw new AppError('Gmail account is not connected. Reconnect Gmail first.', 400);
  }

  const email = await gmailService.fetchEmailById(
    { ...req.user, refreshToken: tokenRecord.refreshToken },
    existing.emailId
  );

  if (!email) {
    throw new AppError('Original email could not be fetched from Gmail.', 404);
  }

  const preferences = await preferenceRepository.findByUserId(req.user.id);
  const classification = await spamFilter.classify(email, preferences);

  if (classification.isSpam) {
    await notificationRepository.updateStatusById(existing.id, req.user.id, {
      status: 'skipped',
      matchReason: classification.reason || 'Spam detected'
    });
    const updated = await notificationRepository.findByIdForUser(existing.id, req.user.id);
    return res.status(200).json({
      success: true,
      data: { notification: updated }
    });
  }

  const outboundEmail = existing.summary
    ? {
        ...email,
        body: existing.urgency ? `[${existing.urgency}] ${existing.summary}` : existing.summary
      }
    : email;

  let userSettings = { fallbackEnabled: false, telegramChatId: null };
  try {
    userSettings = await userSettingsRepository.findByUserId(req.user.id);
  } catch {
    // Keep fallback disabled if settings cannot be loaded
  }

  const delivery = await deliverAlertWithFallback({
    phone: req.user.whatsappNumber,
    outboundEmail,
    userSettings,
    whatsapp: whatsappService,
    telegram: telegramService
  });

  if (!delivery.success) {
    await notificationRepository.updateStatusById(existing.id, req.user.id, {
      status: 'failed',
      matchReason: (delivery.error || 'Retry delivery failed').slice(0, 255),
      summary: existing.summary || null,
      urgency: existing.urgency || null
    });
    throw new AppError(delivery.error || 'Retry delivery failed.', 502);
  }

  await notificationRepository.updateStatusById(existing.id, req.user.id, {
    status: 'sent',
    deliveryChannel: delivery.deliveryChannel,
    matchReason:
      delivery.deliveryChannel === 'telegram'
        ? `Fallback via Telegram (${delivery.fallbackError})`.slice(0, 255)
        : classification.reason || existing.matchReason,
    waMessageId: delivery.waMessageId || null,
    sentAt: new Date(),
    summary: existing.summary || null,
    urgency: existing.urgency || null
  });

  const updated = await notificationRepository.findByIdForUser(existing.id, req.user.id);
  return res.status(200).json({
    success: true,
    data: { notification: updated }
  });
}

module.exports = {
  resetTestAlertRateLimit,
  escapeCsvCell,
  buildNotificationsCsv,
  listNotifications,
  exportNotifications,
  sendTestAlert,
  retryNotification
};
