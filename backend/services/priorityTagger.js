const HIGH_PRIORITY_REGEX =
  /\b(urgent|interview|deadline|otp|exam|placement|offer|meeting|asap|critical)\b/i;
const LOW_PRIORITY_REGEX =
  /\b(fyi|newsletter|digest|roundup|weekly|monthly|unsubscribe|promotional|promo)\b/i;

function extractActionNeeded(email, priority) {
  const text = `${String(email?.subject || '')} ${String(email?.body || '')}`;

  if (/\b(otp|verification code|verify now|verify your|passcode|2fa)\b/i.test(text)) {
    return 'Verify Now';
  }
  if (/\b(meeting|zoom|google meet|teams|interview|join call|webinar)\b/i.test(text)) {
    return 'Join Meeting';
  }
  if (/\b(reply|respond|confirm|rsvp|get back|let us know|please send)\b/i.test(text)) {
    return 'Reply Required';
  }
  if (/\b(deadline|exam|assignment|submit|due|invoice|payment|offer)\b/i.test(text)) {
    return 'Action Required';
  }
  if (priority === 'LOW') {
    return 'Read Only';
  }
  return priority === 'HIGH' ? 'Reply Required' : 'Read Only';
}

function tagEmailPriority(email, { isWhitelisted = false } = {}) {
  const sender = String(email?.sender || '');
  const subject = String(email?.subject || '');
  const body = String(email?.body || '');
  const combined = `${subject} ${body}`;

  let priority = 'MEDIUM';
  if (isWhitelisted || HIGH_PRIORITY_REGEX.test(combined)) {
    priority = 'HIGH';
  } else if (LOW_PRIORITY_REGEX.test(`${sender} ${combined}`)) {
    priority = 'LOW';
  }

  const actionNeeded = extractActionNeeded(email, priority);
  return { priority, actionNeeded };
}

function buildStructuredSummary(email, { summary, priority, actionNeeded } = {}) {
  const fallback = String(email?.body || '').replace(/\s+/g, ' ').trim().slice(0, 180) || '-';
  return {
    from: String(email?.sender || 'unknown'),
    subject: String(email?.subject || '(no subject)'),
    priority: priority || 'MEDIUM',
    summary: String(summary || fallback),
    actionNeeded: actionNeeded || 'Read Only'
  };
}

module.exports = {
  HIGH_PRIORITY_REGEX,
  LOW_PRIORITY_REGEX,
  extractActionNeeded,
  tagEmailPriority,
  buildStructuredSummary
};