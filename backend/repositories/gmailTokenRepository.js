const crypto = require('crypto');
const db = require('../config/db');

const ALGORITHM = 'aes-256-gcm';

function getEncryptionKey() {
  const rawKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!rawKey || !String(rawKey).trim()) {
    throw new Error('TOKEN_ENCRYPTION_KEY environment variable is required.');
  }
  const trimmed = String(rawKey).trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return crypto.createHash('sha256').update(trimmed).digest();
}

function encryptToken(plainText) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptToken(payload) {
  const parts = String(payload || '').split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted token format.');
  }
  const [ivHex, authTagHex, cipherHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

async function upsertToken(userId, refreshToken) {
  const encrypted = encryptToken(refreshToken);
  await db.execute(
    `INSERT INTO gmail_tokens (user_id, refresh_token)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE refresh_token = VALUES(refresh_token)`,
    [userId, encrypted]
  );
  return { userId, saved: true };
}

async function findByUserId(userId) {
  const rows = await db.query(
    'SELECT user_id, refresh_token, updated_at FROM gmail_tokens WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (!rows[0]) return null;
  return {
    userId: rows[0].user_id,
    refreshToken: decryptToken(rows[0].refresh_token),
    updatedAt: rows[0].updated_at
  };
}

async function hasToken(userId) {
  const rows = await db.query(
    'SELECT 1 AS present FROM gmail_tokens WHERE user_id = ? LIMIT 1',
    [userId]
  );
  return rows.length > 0;
}

async function listConnectedUserIds() {
  const rows = await db.query('SELECT user_id FROM gmail_tokens');
  return rows.map((row) => row.user_id);
}

async function deleteByUserId(userId) {
  const result = await db.execute('DELETE FROM gmail_tokens WHERE user_id = ?', [userId]);
  return result.affectedRows > 0;
}

module.exports = {
  encryptToken,
  decryptToken,
  upsertToken,
  findByUserId,
  hasToken,
  listConnectedUserIds,
  deleteByUserId
};
