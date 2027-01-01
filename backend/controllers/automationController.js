const userSettingsRepository = require('../repositories/userSettingsRepository');
const telegramService = require('../services/telegramService');
const { AppError } = require('../middleware/errorHandler');

const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const TELEGRAM_TEST_COOLDOWN_MS = 60 * 1000;
const lastTelegramTestByUserId = new Map();

function resetTelegramTestRateLimit() {
  lastTelegramTestByUserId.clear();
}

function isValidTimeZone(tz) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

async function getAutomation(req, res) {
  const settings = await userSettingsRepository.findByUserId(req.user.id);
  res.status(200).json({
    success: true,
    data: { settings }
  });
}

async function updateAutomation(req, res) {
  const body = req.body || {};
  const patch = {};

  if (body.autoPollEnabled !== undefined) {
    if (typeof body.autoPollEnabled !== 'boolean') {
      throw new AppError('autoPollEnabled must be a boolean.', 400);
    }
    patch.autoPollEnabled = body.autoPollEnabled;
  }

  if (body.aiSummaryEnabled !== undefined) {
    if (typeof body.aiSummaryEnabled !== 'boolean') {
      throw new AppError('aiSummaryEnabled must be a boolean.', 400);
    }
    patch.aiSummaryEnabled = body.aiSummaryEnabled;
  }

  if (body.quietEnabled !== undefined) {
    if (typeof body.quietEnabled !== 'boolean') {
      throw new AppError('quietEnabled must be a boolean.', 400);
    }
    patch.quietEnabled = body.quietEnabled;
  }

  if (body.quietStart !== undefined) {
    const val = String(body.quietStart).trim().slice(0, 5);
    if (!TIME_HHMM_REGEX.test(val)) {
      throw new AppError('quietStart must be in HH:MM format (00:00 - 23:59).', 400);
    }
    patch.quietStart = val;
  }

  if (body.quietEnd !== undefined) {
    const val = String(body.quietEnd).trim().slice(0, 5);
    if (!TIME_HHMM_REGEX.test(val)) {
      throw new AppError('quietEnd must be in HH:MM format (00:00 - 23:59).', 400);
    }
    patch.quietEnd = val;
  }

  if (body.timezone !== undefined) {
    const tz = String(body.timezone).trim();
    if (!tz || !isValidTimeZone(tz)) {
      throw new AppError('Invalid IANA timezone (e.g. Asia/Kolkata).', 400);
    }
    patch.timezone = tz;
  }

  if (body.fallbackEnabled !== undefined) {
    if (typeof body.fallbackEnabled !== 'boolean') {
      throw new AppError('fallbackEnabled must be a boolean.', 400);
    }
    patch.fallbackEnabled = body.fallbackEnabled;
  }

  if (body.telegramChatId !== undefined) {
    const raw = body.telegramChatId === null ? '' : String(body.telegramChatId).trim();
    if (raw && !/^-?\d{5,20}$/.test(raw)) {
      throw new AppError('telegramChatId must be a valid numeric Telegram chat ID.', 400);
    }
    patch.telegramChatId = raw || null;
  }

  const settings = await userSettingsRepository.upsertByUserId(req.user.id, patch);
  res.status(200).json({
    success: true,
    data: { settings }
  });
}

async function sendTelegramTest(req, res) {
  const settings = await userSettingsRepository.findByUserId(req.user.id);
  if (!settings.telegramChatId) {
    throw new AppError('Telegram chat ID is not configured. Save it in Settings first.', 400);
  }

  const now = Date.now();
  const last = lastTelegramTestByUserId.get(req.user.id);
  if (last && now - last < TELEGRAM_TEST_COOLDOWN_MS) {
    const waitSec = Math.ceil((TELEGRAM_TEST_COOLDOWN_MS - (now - last)) / 1000);
    throw new AppError(`Telegram test rate limit: wait ${waitSec}s before trying again.`, 429);
  }

  const result = await telegramService.sendAlert(settings.telegramChatId, {
    sender: 'Mail2WhatsApp',
    subject: 'Test Telegram Fallback Alert',
    body: 'Your Telegram fallback notification channel is active.'
  });

  if (!result.success) {
    throw new AppError(result.error || 'Failed to send Telegram test alert.', 502);
  }

  lastTelegramTestByUserId.set(req.user.id, now);
  res.status(200).json({
    success: true,
    data: {
      sent: true,
      messageId: result.messageId || null
    }
  });
}

module.exports = {
  resetTelegramTestRateLimit,
  getAutomation,
  updateAutomation,
  sendTelegramTest
};
