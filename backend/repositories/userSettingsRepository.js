const db = require('../config/db');

function defaultSettings(userId) {
  return {
    userId,
    autoPollEnabled: false,
    aiSummaryEnabled: false,
    quietEnabled: false,
    quietStart: '23:00',
    quietEnd: '07:00',
    timezone: 'Asia/Kolkata',
    fallbackEnabled: false,
    telegramChatId: null,
    lastCheckedAt: null,
    updatedAt: null
  };
}

function normalizeTime(value, fallback) {
  if (!value) return fallback;
  const text = String(value);
  return text.length >= 5 ? text.slice(0, 5) : text;
}

function formatSettings(row, userId) {
  if (!row) return defaultSettings(userId);
  return {
    userId: row.user_id,
    autoPollEnabled: Boolean(row.auto_poll_enabled),
    aiSummaryEnabled: Boolean(row.ai_summary_enabled),
    quietEnabled: Boolean(row.quiet_enabled),
    quietStart: normalizeTime(row.quiet_start, '23:00'),
    quietEnd: normalizeTime(row.quiet_end, '07:00'),
    timezone: row.timezone || 'Asia/Kolkata',
    fallbackEnabled: Boolean(row.fallback_enabled),
    telegramChatId: row.telegram_chat_id || null,
    lastCheckedAt: row.last_checked_at || null,
    updatedAt: row.updated_at || null
  };
}

async function findByUserId(userId) {
  const rows = await db.query(
    `SELECT user_id, auto_poll_enabled, ai_summary_enabled, quiet_enabled,
            quiet_start, quiet_end, timezone, fallback_enabled,
            telegram_chat_id, last_checked_at, updated_at
     FROM user_settings
     WHERE user_id = ?
     LIMIT 1`,
    [userId]
  );
  return formatSettings(rows[0] || null, userId);
}

async function upsertByUserId(userId, patch = {}) {
  const current = await findByUserId(userId);
  const next = {
    autoPollEnabled:
      typeof patch.autoPollEnabled === 'boolean'
        ? patch.autoPollEnabled
        : current.autoPollEnabled,
    aiSummaryEnabled:
      typeof patch.aiSummaryEnabled === 'boolean'
        ? patch.aiSummaryEnabled
        : current.aiSummaryEnabled,
    quietEnabled:
      typeof patch.quietEnabled === 'boolean' ? patch.quietEnabled : current.quietEnabled,
    quietStart: patch.quietStart !== undefined ? patch.quietStart : current.quietStart,
    quietEnd: patch.quietEnd !== undefined ? patch.quietEnd : current.quietEnd,
    timezone: patch.timezone !== undefined ? patch.timezone : current.timezone,
    fallbackEnabled:
      typeof patch.fallbackEnabled === 'boolean'
        ? patch.fallbackEnabled
        : current.fallbackEnabled,
    telegramChatId:
      patch.telegramChatId !== undefined ? patch.telegramChatId : current.telegramChatId
  };

  await db.execute(
    `INSERT INTO user_settings (
       user_id, auto_poll_enabled, ai_summary_enabled, quiet_enabled,
       quiet_start, quiet_end, timezone, fallback_enabled, telegram_chat_id
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       auto_poll_enabled = VALUES(auto_poll_enabled),
       ai_summary_enabled = VALUES(ai_summary_enabled),
       quiet_enabled = VALUES(quiet_enabled),
       quiet_start = VALUES(quiet_start),
       quiet_end = VALUES(quiet_end),
       timezone = VALUES(timezone),
       fallback_enabled = VALUES(fallback_enabled),
       telegram_chat_id = VALUES(telegram_chat_id)`,
    [
      userId,
      next.autoPollEnabled ? 1 : 0,
      next.aiSummaryEnabled ? 1 : 0,
      next.quietEnabled ? 1 : 0,
      `${normalizeTime(next.quietStart, '23:00')}:00`,
      `${normalizeTime(next.quietEnd, '07:00')}:00`,
      String(next.timezone || 'Asia/Kolkata').slice(0, 64),
      next.fallbackEnabled ? 1 : 0,
      next.telegramChatId ? String(next.telegramChatId).trim().slice(0, 64) : null
    ]
  );

  return findByUserId(userId);
}

async function updateLastCheckedAt(userId, checkedAt = new Date()) {
  const timestamp = checkedAt instanceof Date ? checkedAt : new Date(checkedAt);
  await db.execute(
    `INSERT INTO user_settings (user_id, last_checked_at)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE last_checked_at = VALUES(last_checked_at)`,
    [userId, timestamp]
  );
  return timestamp;
}

async function listAutoPollUserIds() {
  const rows = await db.query(
    `SELECT us.user_id
     FROM user_settings us
     INNER JOIN gmail_tokens gt ON gt.user_id = us.user_id
     WHERE us.auto_poll_enabled = 1
     ORDER BY us.user_id ASC`
  );
  return rows.map((r) => r.user_id);
}

async function listQuietHoursUserIds() {
  const rows = await db.query(
    `SELECT DISTINCT user_id
     FROM notifications
     WHERE status = 'held' AND digest_sent_at IS NULL
     ORDER BY user_id ASC`
  );
  return rows.map((r) => r.user_id);
}

module.exports = {
  defaultSettings,
  findByUserId,
  upsertByUserId,
  updateLastCheckedAt,
  listAutoPollUserIds,
  listQuietHoursUserIds
};
