/**
 * Rule-Based Spam & Preference Filter (No external AI)
 * ---------------------------------------------------------------------------
 * Required contract:
 * - classify(email, preferences) -> Promise<{ isSpam: boolean, isPreferred: boolean, reason: string }>
 *
 * Rules:
 * 1. Check blocked keywords (default + user spamKeywords) and obvious spam patterns.
 * 2. Spam ALWAYS wins — even if sender or priority keywords also match.
 * 3. Otherwise mark preferred when preferredSenders or priorityKeywords match.
 */

const { matchesWhitelist } = require('./whitelistStore');

const DEFAULT_SPAM_KEYWORDS = [
  'lottery',
  'free money',
  'cash prize',
  'winner',
  'crypto giveaway',
  'claim your prize',
  'claim now',
  'wire transfer',
  'verify your bank',
  'account suspended',
  'click here to verify',
  'bitcoin doubler',
  'limited time offer',
  'act now'
];

const SPAM_PATTERNS = [
  {
    name: 'excessive punctuation',
    regex: /!{3,}|\${3,}/
  },
  {
    name: 'raw IP address link',
    regex: /https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?/i
  },
  {
    name: 'suspicious shortener or spam domain link',
    regex: /https?:\/\/(?:bit\.ly|tinyurl\.com|rb\.gy|is\.gd)\/|https?:\/\/[^\s]+\.(?:xyz|top|click|gq|tk|ml|cf)(?:\/|\b)/i
  }
];

function extractSenderEmail(sender) {
  const raw = String(sender || '').trim().toLowerCase();
  const angleMatch = raw.match(/<([^>]+)>/);
  return angleMatch ? angleMatch[1].trim() : raw;
}

function hasExcessiveAllCaps(subject) {
  const letters = String(subject || '').replace(/[^a-zA-Z]/g, '');
  if (letters.length < 15) {
    return false;
  }
  const upperCount = (letters.match(/[A-Z]/g) || []).length;
  const words = String(subject || '').trim().split(/\s+/).filter(Boolean);
  return words.length >= 4 && upperCount / letters.length >= 0.75;
}

function normalizeList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
}

async function classify(email, preferences = {}, whitelistRules = []) {
  const wlMatch = matchesWhitelist(email, whitelistRules);
  if (wlMatch.matched) {
    return {
      isSpam: false,
      isPreferred: true,
      isWhitelisted: true,
      reason: wlMatch.reason || 'Whitelisted rule matched'
    };
  }

  const rawSender = String(email?.sender || '').toLowerCase();
  const senderEmail = extractSenderEmail(rawSender);
  const subject = String(email?.subject || '');
  const subjectLower = subject.toLowerCase();
  const bodyLower = String(email?.body || '').toLowerCase();
  const fullTextLower = `${rawSender} ${subjectLower} ${bodyLower}`;

  // 1. Blocked keywords (built-in + user's spamKeywords)
  const userSpamKeywords = normalizeList(preferences.spamKeywords);
  const spamKeywords = [...new Set([...DEFAULT_SPAM_KEYWORDS, ...userSpamKeywords])];

  const matchedSpamKeyword = spamKeywords.find((kw) => fullTextLower.includes(kw));
  if (matchedSpamKeyword) {
    return {
      isSpam: true,
      isPreferred: false,
      reason: `Spam keyword matched: ${matchedSpamKeyword}`
    };
  }

  // 2. Obvious spam patterns (checked before preferences so spam is NEVER sent)
  if (hasExcessiveAllCaps(subject)) {
    return {
      isSpam: true,
      isPreferred: false,
      reason: 'Spam pattern matched: excessive ALL-CAPS subject'
    };
  }

  const matchedPattern = SPAM_PATTERNS.find((p) => p.regex.test(`${subject} ${email?.body || ''}`));
  if (matchedPattern) {
    return {
      isSpam: true,
      isPreferred: false,
      reason: `Spam pattern matched: ${matchedPattern.name}`
    };
  }

  // 3. Preferred senders or priority keywords (only when NOT spam)
  const preferredSenders = normalizeList(preferences.preferredSenders);
  const priorityKeywords = normalizeList(preferences.priorityKeywords);

  const matchedSender = preferredSenders.find(
    (rule) => senderEmail.includes(rule) || rawSender.includes(rule)
  );
  if (matchedSender) {
    return {
      isSpam: false,
      isPreferred: true,
      reason: `Preferred sender matched: ${matchedSender}`
    };
  }

  const matchedPriority = priorityKeywords.find((kw) =>
    `${subjectLower} ${bodyLower}`.includes(kw)
  );
  if (matchedPriority) {
    return {
      isSpam: false,
      isPreferred: true,
      reason: `Priority keyword matched: ${matchedPriority}`
    };
  }

  return {
    isSpam: false,
    isPreferred: false,
    reason: 'Not spam, no preference matched'
  };
}

module.exports = {
  DEFAULT_SPAM_KEYWORDS,
  extractSenderEmail,
  hasExcessiveAllCaps,
  classify
};
