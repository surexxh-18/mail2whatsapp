const db = require('../config/db');

function formatNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    emailId: row.email_id,
    sender: row.sender,
    subject: row.subject,
    summary: row.summary || null,
    urgency: row.urgency || null,
    matchReason: row.match_reason,
    status: row.status,
    deliveryChannel: row.delivery_channel || null,
    matchedRole: row.matched_role || null,
    waMessageId: row.wa_message_id,
    sentAt: row.sent_at,
    digestSentAt: row.digest_sent_at || null
  };
}

/**
 * Insert notification row as 'pending' before sending so duplicate (user_id, email_id)
 * emails are never sent twice even across concurrent runs.
 */
async function createPendingIfNew({ userId, emailId, sender, subject, matchReason = null }) {
  const result = await db.execute(
    `INSERT IGNORE INTO notifications (user_id, email_id, sender, subject, match_reason, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [
      userId,
      String(emailId),
      String(sender || '').slice(0, 255),
      String(subject || '').slice(0, 500),
      matchReason ? String(matchReason).slice(0, 255) : null
    ]
  );

  if (result.affectedRows === 0) {
    return { created: false, id: null };
  }

  return { created: true, id: result.insertId };
}

async function updateStatusById(
  id,
  userId,
  {
    status,
    deliveryChannel = null,
    matchedRole = null,
    matchReason = null,
    waMessageId = null,
    sentAt = null,
    summary = null,
    urgency = null
  }
) {
  const result = await db.execute(
    `UPDATE notifications
     SET status = ?,
         delivery_channel = COALESCE(?, delivery_channel),
         matched_role = COALESCE(?, matched_role),
         match_reason = COALESCE(?, match_reason),
         wa_message_id = COALESCE(?, wa_message_id),
         sent_at = COALESCE(?, sent_at),
         summary = COALESCE(?, summary),
         urgency = COALESCE(?, urgency)
     WHERE id = ? AND user_id = ?`,
    [status, deliveryChannel, matchedRole, matchReason, waMessageId, sentAt, summary, urgency, id, userId]
  );
  return result.affectedRows > 0;
}

async function updateStatusByWaMessageId(waMessageId, status) {
  const result = await db.execute(
    'UPDATE notifications SET status = ? WHERE wa_message_id = ?',
    [status, waMessageId]
  );
  return result.affectedRows > 0;
}

async function findByIdForUser(id, userId) {
  const rows = await db.query(
    `SELECT id, user_id, email_id, sender, subject, summary, urgency, match_reason, status, delivery_channel, matched_role, wa_message_id, sent_at, digest_sent_at
     FROM notifications
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [id, userId]
  );
  return formatNotification(rows[0] || null);
}

async function findByUserId(userId, { status, limit = 50, offset = 0 } = {}) {
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const parsedOffset = Math.max(0, parseInt(offset, 10) || 0);

  const whereClauses = ['user_id = ?'];
  const params = [userId];

  if (status) {
    whereClauses.push('status = ?');
    params.push(status);
  }

  const whereSql = whereClauses.join(' AND ');

  const rows = await db.query(
    `SELECT id, user_id, email_id, sender, subject, summary, urgency, match_reason, status, delivery_channel, matched_role, wa_message_id, sent_at, digest_sent_at
     FROM notifications
     WHERE ${whereSql}
     ORDER BY id DESC
     LIMIT ? OFFSET ?`,
    [...params, parsedLimit, parsedOffset]
  );

  const countRows = await db.query(
    `SELECT COUNT(*) AS total FROM notifications WHERE ${whereSql}`,
    params
  );

  return {
    items: rows.map(formatNotification),
    total: Number(countRows[0]?.total || 0),
    limit: parsedLimit,
    offset: parsedOffset
  };
}

async function findAllForExport(userId, { status, fromDate, toDate } = {}) {
  const whereClauses = ['user_id = ?'];
  const params = [userId];

  if (status) {
    whereClauses.push('status = ?');
    params.push(status);
  }
  if (fromDate) {
    whereClauses.push('sent_at >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    whereClauses.push('sent_at <= ?');
    params.push(toDate);
  }

  const whereSql = whereClauses.join(' AND ');
  const rows = await db.query(
    `SELECT id, user_id, email_id, sender, subject, summary, urgency, match_reason, status, delivery_channel, matched_role, wa_message_id, sent_at, digest_sent_at
     FROM notifications
     WHERE ${whereSql}
     ORDER BY id DESC`,
    params
  );

  return rows.map(formatNotification);
}

async function getSummaryByUserId(userId) {
  const rows = await db.query(
    `SELECT status, COUNT(*) AS count
     FROM notifications
     WHERE user_id = ?
     GROUP BY status`,
    [userId]
  );

  const summary = {
    total: 0,
    pending: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    skipped: 0,
    held: 0
  };

  for (const row of rows) {
    const count = Number(row.count || 0);
    if (Object.prototype.hasOwnProperty.call(summary, row.status)) {
      summary[row.status] = count;
    }
    summary.total += count;
  }

  return summary;
}

async function findHeldForDigest(userId) {
  const rows = await db.query(
    `SELECT id, user_id, email_id, sender, subject, summary, urgency, match_reason, status, delivery_channel, matched_role, wa_message_id, sent_at, digest_sent_at
     FROM notifications
     WHERE user_id = ? AND status = 'held' AND digest_sent_at IS NULL
     ORDER BY id ASC`,
    [userId]
  );
  return rows.map(formatNotification);
}

async function markDigestSent(ids, userId, sentAt = new Date()) {
  if (!Array.isArray(ids) || ids.length === 0) return 0;
  const placeholders = ids.map(() => '?').join(', ');
  const result = await db.execute(
    `UPDATE notifications
     SET status = 'sent',
         delivery_channel = COALESCE(delivery_channel, 'whatsapp'),
         sent_at = COALESCE(sent_at, ?),
         digest_sent_at = ?
     WHERE user_id = ? AND status = 'held' AND digest_sent_at IS NULL AND id IN (${placeholders})`,
    [sentAt, sentAt, userId, ...ids]
  );
  return result.affectedRows || 0;
}

module.exports = {
  formatNotification,
  createPendingIfNew,
  updateStatusById,
  updateStatusByWaMessageId,
  findByIdForUser,
  findByUserId,
  findAllForExport,
  findHeldForDigest,
  markDigestSent,
  getSummaryByUserId
};
