const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_WHITELIST_PATH = path.resolve(__dirname, '../data/whitelist.json');

function ensureFile(filePath = DEFAULT_WHITELIST_PATH) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '[]', 'utf8');
  }
}

function readRules(filePath = DEFAULT_WHITELIST_PATH) {
  ensureFile(filePath);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRules(rules, filePath = DEFAULT_WHITELIST_PATH) {
  ensureFile(filePath);
  fs.writeFileSync(filePath, JSON.stringify(rules, null, 2), 'utf8');
}

function listRules({ userId = null, filePath = DEFAULT_WHITELIST_PATH } = {}) {
  const rules = readRules(filePath);
  if (userId === null || userId === undefined) return rules;
  return rules.filter((r) => r.userId === userId || r.userId === null);
}

function addRule({ userId = null, type, value }, { filePath = DEFAULT_WHITELIST_PATH } = {}) {
  const cleanType = String(type || '').trim().toLowerCase();
  const cleanValue = String(value || '').trim();
  if (cleanType !== 'sender' && cleanType !== 'keyword') {
    throw new Error('Whitelist rule type must be "sender" or "keyword".');
  }
  if (!cleanValue) {
    throw new Error('Whitelist rule value is required.');
  }

  const rules = readRules(filePath);
  const existing = rules.find(
    (r) =>
      (r.userId === userId || r.userId === null) &&
      r.type === cleanType &&
      r.value.toLowerCase() === cleanValue.toLowerCase()
  );
  if (existing) {
    return existing;
  }

  const rule = {
    id: crypto.randomUUID(),
    userId,
    type: cleanType,
    value: cleanValue.slice(0, 200),
    createdAt: new Date().toISOString()
  };
  rules.unshift(rule);
  writeRules(rules, filePath);
  return rule;
}

function removeRule(id, { userId = null, filePath = DEFAULT_WHITELIST_PATH } = {}) {
  const rules = readRules(filePath);
  const next = rules.filter(
    (r) =>
      !(
        r.id === id &&
        (userId === null || userId === undefined || r.userId === userId || r.userId === null)
      )
  );
  if (next.length === rules.length) return false;
  writeRules(next, filePath);
  return true;
}

function matchesWhitelist(email, rules = []) {
  if (!email || !Array.isArray(rules) || rules.length === 0) {
    return { matched: false, rule: null, reason: null };
  }

  const senderRaw = String(email.sender || '').toLowerCase();
  const subjectLower = String(email.subject || '').toLowerCase();
  const bodyLower = String(email.body || '').toLowerCase();
  const content = `${subjectLower} ${bodyLower}`;

  for (const rule of rules) {
    const val = String(rule && rule.value ? rule.value : '').trim().toLowerCase();
    if (!val) continue;

    if (rule.type === 'sender' && senderRaw.includes(val)) {
      return {
        matched: true,
        rule,
        reason: `Whitelisted sender matched: ${rule.value}`
      };
    }

    if (rule.type === 'keyword' && (content.includes(val) || senderRaw.includes(val))) {
      return {
        matched: true,
        rule,
        reason: `Whitelisted keyword matched: ${rule.value}`
      };
    }
  }

  return { matched: false, rule: null, reason: null };
}

module.exports = {
  DEFAULT_WHITELIST_PATH,
  listRules,
  addRule,
  removeRule,
  matchesWhitelist
};