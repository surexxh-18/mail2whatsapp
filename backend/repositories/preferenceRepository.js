const db = require('../config/db');

function parseJsonArray(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed.map((item) => String(item).trim()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function formatPreference(row, fallbackUserId) {
  if (!row) {
    return {
      userId: fallbackUserId,
      preferredSenders: [],
      priorityKeywords: [],
      spamKeywords: [],
      updatedAt: null
    };
  }
  return {
    id: row.id,
    userId: row.user_id,
    preferredSenders: parseJsonArray(row.preferred_senders),
    priorityKeywords: parseJsonArray(row.priority_keywords),
    spamKeywords: parseJsonArray(row.spam_keywords),
    updatedAt: row.updated_at
  };
}

async function findByUserId(userId) {
  const rows = await db.query(
    `SELECT id, user_id, preferred_senders, priority_keywords, spam_keywords, updated_at
     FROM preferences
     WHERE user_id = ?
     LIMIT 1`,
    [userId]
  );
  return formatPreference(rows[0] || null, userId);
}

async function upsertByUserId(userId, { preferredSenders = [], priorityKeywords = [], spamKeywords = [] }) {
  const cleanSenders = parseJsonArray(preferredSenders);
  const cleanPriority = parseJsonArray(priorityKeywords);
  const cleanSpam = parseJsonArray(spamKeywords);

  await db.execute(
    `INSERT INTO preferences (user_id, preferred_senders, priority_keywords, spam_keywords)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       preferred_senders = VALUES(preferred_senders),
       priority_keywords = VALUES(priority_keywords),
       spam_keywords = VALUES(spam_keywords)`,
    [
      userId,
      JSON.stringify(cleanSenders),
      JSON.stringify(cleanPriority),
      JSON.stringify(cleanSpam)
    ]
  );

  return findByUserId(userId);
}

module.exports = {
  parseJsonArray,
  formatPreference,
  findByUserId,
  upsertByUserId
};
