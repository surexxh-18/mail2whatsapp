const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_PROCESSED_PATH = path.resolve(__dirname, '../data/processedEmailIds.json');
const MAX_ENTRIES = 2000;

function ensureFile(filePath = DEFAULT_PROCESSED_PATH) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '[]', 'utf8');
  }
}

function readEntries(filePath = DEFAULT_PROCESSED_PATH) {
  ensureFile(filePath);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeEntries(entries, filePath = DEFAULT_PROCESSED_PATH) {
  ensureFile(filePath);
  const trimmed = Array.isArray(entries) ? entries.slice(0, MAX_ENTRIES) : [];
  fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2), 'utf8');
}

function computeEmailKey(email) {
  const msgId = String(email?.messageId || '').trim();
  if (msgId) return msgId;
  const raw = `${String(email?.sender || '')}|${String(email?.subject || '')}|${String(
    email?.receivedAt || ''
  )}`;
  return `hash_${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32)}`;
}

function hasProcessedEmail(userId, emailKey, filePath = DEFAULT_PROCESSED_PATH) {
  if (!emailKey) return false;
  const entries = readEntries(filePath);
  return entries.some((e) => e.userId === userId && e.emailKey === emailKey);
}

function markEmailProcessed(userId, emailKey, filePath = DEFAULT_PROCESSED_PATH) {
  if (!emailKey) return false;
  const entries = readEntries(filePath);
  if (entries.some((e) => e.userId === userId && e.emailKey === emailKey)) {
    return false;
  }
  entries.unshift({
    userId,
    emailKey,
    processedAt: new Date().toISOString()
  });
  writeEntries(entries, filePath);
  return true;
}

module.exports = {
  DEFAULT_PROCESSED_PATH,
  computeEmailKey,
  hasProcessedEmail,
  markEmailProcessed
};