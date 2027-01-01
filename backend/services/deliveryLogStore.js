const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_LOGS_PATH = path.resolve(__dirname, '../data/deliveryLogs.json');

function ensureFile(filePath = DEFAULT_LOGS_PATH) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '[]', 'utf8');
  }
}

function readLogs(filePath = DEFAULT_LOGS_PATH) {
  ensureFile(filePath);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLogs(logs, filePath = DEFAULT_LOGS_PATH) {
  ensureFile(filePath);
  const trimmed = Array.isArray(logs) ? logs.slice(0, 500) : [];
  fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2), 'utf8');
}

function recordDeliveryLog(entry, filePath = DEFAULT_LOGS_PATH) {
  const logs = readLogs(filePath);
  const item = {
    id: entry.id || crypto.randomUUID(),
    userId: entry.userId || null,
    notificationId: entry.notificationId || null,
    emailSubject: String(entry.emailSubject || '(no subject)').slice(0, 500),
    sender: String(entry.sender || 'unknown').slice(0, 255),
    recipient: entry.recipient ? String(entry.recipient).slice(0, 64) : null,
    twilioSid: entry.twilioSid || null,
    status: entry.status || 'failed',
    errorMessage: entry.errorMessage ? String(entry.errorMessage).slice(0, 300) : null,
    summary: entry.summary ? String(entry.summary).slice(0, 500) : null,
    priority: entry.priority || null,
    actionNeeded: entry.actionNeeded || null,
    suggestedReplies: Array.isArray(entry.suggestedReplies) ? entry.suggestedReplies.slice(0, 3) : [],
    timestamp: entry.timestamp || new Date().toISOString()
  };

  logs.unshift(item);
  writeLogs(logs, filePath);
  return item;
}

function listDeliveryLogs({ userId = null, filePath = DEFAULT_LOGS_PATH } = {}) {
  const logs = readLogs(filePath);
  const filtered =
    userId !== null && userId !== undefined
      ? logs.filter((item) => item.userId === userId || item.userId === null)
      : logs;
  return filtered.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

function findDeliveryLogById(id, { userId = null, filePath = DEFAULT_LOGS_PATH } = {}) {
  const logs = readLogs(filePath);
  return (
    logs.find(
      (item) =>
        item.id === id &&
        (userId === null || userId === undefined || item.userId === userId || item.userId === null)
    ) || null
  );
}

function updateDeliveryLog(id, patch = {}, { userId = null, filePath = DEFAULT_LOGS_PATH } = {}) {
  const logs = readLogs(filePath);
  const idx = logs.findIndex(
    (item) =>
      item.id === id &&
      (userId === null || userId === undefined || item.userId === userId || item.userId === null)
  );
  if (idx === -1) return null;

  logs[idx] = {
    ...logs[idx],
    ...patch,
    timestamp: patch.timestamp || new Date().toISOString()
  };
  writeLogs(logs, filePath);
  return logs[idx];
}

function getLastSentAt({ userId = null, filePath = DEFAULT_LOGS_PATH } = {}) {
  const logs = listDeliveryLogs({ userId, filePath });
  const sent = logs.find((item) => item.status === 'sent' || item.status === 'delivered');
  return sent ? sent.timestamp : null;
}

module.exports = {
  DEFAULT_LOGS_PATH,
  recordDeliveryLog,
  listDeliveryLogs,
  findDeliveryLogById,
  updateDeliveryLog,
  getLastSentAt
};