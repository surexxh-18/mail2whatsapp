/**
 * Quiet Hours & Morning Digest Service
 * ------------------------------------
 * - Evaluates HH:MM ranges in the user's IANA timezone (default Asia/Kolkata).
 * - Correctly handles ranges crossing midnight (e.g. 23:00 -> 07:00).
 * - Splits long morning digests into safe message chunks.
 * - Marks held notifications with digest_sent_at ONLY after delivery succeeds,
 *   so restarts never double-send and failures never lose alerts.
 */

const userRepository = require('../repositories/userRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');
const notificationRepository = require('../repositories/notificationRepository');
const whatsappService = require('./whatsappService');

const DEFAULT_DIGEST_MAX_CHARS = 900;
let isDigestInProgress = false;

function parseTimeToMinutes(hhmm) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(String(hhmm || '').trim());
  if (!match) return null;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

function getLocalMinutes(date, timezone = 'Asia/Kolkata') {
  const validDate = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone || 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit'
  }).formatToParts(validDate);

  const hourPart = parts.find((p) => p.type === 'hour');
  const minPart = parts.find((p) => p.type === 'minute');
  const rawHour = hourPart ? parseInt(hourPart.value, 10) : 0;
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = minPart ? parseInt(minPart.value, 10) : 0;
  return hour * 60 + minute;
}

function isWithinQuietHours(now, quietStart = '23:00', quietEnd = '07:00', timezone = 'Asia/Kolkata') {
  const startMin = parseTimeToMinutes(quietStart);
  const endMin = parseTimeToMinutes(quietEnd);
  if (startMin === null || endMin === null || startMin === endMin) {
    return false;
  }

  let currentMin;
  try {
    currentMin = getLocalMinutes(now, timezone);
  } catch {
    currentMin = getLocalMinutes(now, 'Asia/Kolkata');
  }

  if (startMin < endMin) {
    // Same-day range (e.g. 13:00 -> 16:00)
    return currentMin >= startMin && currentMin < endMin;
  }

  // Crossing midnight (e.g. 23:00 -> 07:00)
  return currentMin >= startMin || currentMin < endMin;
}

function buildDigestChunks(items, maxChars = DEFAULT_DIGEST_MAX_CHARS) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const header = `Morning Digest (${items.length} held alert${items.length === 1 ? '' : 's'}):`;
  const lines = items.map((item, idx) => {
    const urgencyTag = item.urgency ? `[${item.urgency}] ` : '';
    const snippet = String(item.summary || item.subject || '-').replace(/\s+/g, ' ').trim();
    return `${idx + 1}. ${urgencyTag}${item.sender} — ${item.subject}: ${snippet}`;
  });

  const chunks = [];
  let current = header;

  for (const line of lines) {
    const safeLine = line.length > maxChars ? `${line.slice(0, maxChars - 3)}...` : line;
    const candidate = current ? `${current}\n${safeLine}` : safeLine;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = safeLine;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

async function sendMorningDigestForUser(userId, deps = {}) {
  const now = typeof deps.now === 'function' ? deps.now() : deps.now || new Date();
  const users = deps.userRepository || userRepository;
  const settingsRepo = deps.userSettingsRepository || userSettingsRepository;
  const notifications = deps.notificationRepository || notificationRepository;
  const whatsapp = deps.whatsappService || whatsappService;
  const maxChars = deps.maxChars || DEFAULT_DIGEST_MAX_CHARS;

  const settings = await settingsRepo.findByUserId(userId);
  if (
    settings &&
    settings.quietEnabled &&
    isWithinQuietHours(now, settings.quietStart, settings.quietEnd, settings.timezone)
  ) {
    return { skipped: 'quiet_hours', sentChunks: 0, heldCount: 0 };
  }

  const heldItems = await notifications.findHeldForDigest(userId);
  if (!Array.isArray(heldItems) || heldItems.length === 0) {
    return { skipped: 'none_held', sentChunks: 0, heldCount: 0 };
  }

  const user = await users.findById(userId);
  if (!user || !user.whatsappNumber) {
    return { skipped: 'no_whatsapp', sentChunks: 0, heldCount: heldItems.length };
  }

  const chunks = buildDigestChunks(heldItems, maxChars);
  let sentChunks = 0;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunkLabel =
      chunks.length > 1 ? `Morning Digest (${i + 1}/${chunks.length})` : 'Morning Digest';
    const delivery = await whatsapp.sendAlert(user.whatsappNumber, {
      sender: 'Mail2WhatsApp',
      subject: chunkLabel,
      body: chunks[i],
      receivedAt: now instanceof Date ? now.toISOString() : new Date(now).toISOString()
    });

    if (!delivery || !delivery.success) {
      // Keep held rows untouched (digest_sent_at stays NULL) so alerts are never lost!
      return {
        skipped: null,
        failed: true,
        error: (delivery && delivery.error) || 'Morning digest send failed',
        sentChunks,
        heldCount: heldItems.length
      };
    }

    sentChunks += 1;
  }

  const ids = heldItems.map((item) => item.id);
  const sentAt = now instanceof Date ? now : new Date(now);
  await notifications.markDigestSent(ids, userId, sentAt);

  return {
    skipped: null,
    failed: false,
    sentChunks,
    heldCount: heldItems.length
  };
}

async function sendMorningDigests(deps = {}) {
  if (isDigestInProgress) {
    return { skippedOverlap: true, usersChecked: 0, results: [] };
  }
  isDigestInProgress = true;
  try {
    const settingsRepo = deps.userSettingsRepository || userSettingsRepository;
    const userIds = await settingsRepo.listQuietHoursUserIds();
    const results = [];
    for (const uid of userIds) {
      try {
        const res = await sendMorningDigestForUser(uid, deps);
        results.push({ userId: uid, ...res });
      } catch (err) {
        results.push({ userId: uid, failed: true, error: err.message });
      }
    }
    return { skippedOverlap: false, usersChecked: userIds.length, results };
  } finally {
    isDigestInProgress = false;
  }
}

module.exports = {
  DEFAULT_DIGEST_MAX_CHARS,
  parseTimeToMinutes,
  getLocalMinutes,
  isWithinQuietHours,
  buildDigestChunks,
  sendMorningDigestForUser,
  sendMorningDigests
};
