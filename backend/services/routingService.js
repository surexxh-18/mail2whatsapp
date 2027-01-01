function extractSenderEmail(sender) {
  const raw = String(sender || '').trim().toLowerCase();
  const match = raw.match(/<([^>]+)>/);
  return match ? match[1].trim() : raw;
}

function extractSenderDomain(sender) {
  const email = extractSenderEmail(sender);
  const parts = email.split('@');
  return parts.length === 2 ? parts[1].trim().toLowerCase() : '';
}

function ruleMatchesEmail(rule, email, priority) {
  if (!rule || !rule.enabled) return false;
  const type = String(rule.matchType || '').toLowerCase();
  const rawVal = String(rule.matchValue || '').trim();
  if (!rawVal) return false;

  const senderRaw = String(email?.sender || '').toLowerCase();
  const senderEmail = extractSenderEmail(senderRaw);
  const domain = extractSenderDomain(senderRaw);
  const subjectBody = `${String(email?.subject || '')} ${String(email?.body || '')}`.toLowerCase();

  if (type === 'keyword') {
    const tokens = rawVal
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    return tokens.some((tok) => subjectBody.includes(tok));
  }

  if (type === 'sender') {
    const needle = rawVal.toLowerCase();
    return senderEmail.includes(needle) || senderRaw.includes(needle);
  }

  if (type === 'domain') {
    const targetDomain = rawVal.toLowerCase().replace(/^@/, '');
    return domain === targetDomain || domain.endsWith(`.${targetDomain}`);
  }

  if (type === 'priority') {
    return String(priority || '').toUpperCase() === rawVal.toUpperCase();
  }

  return false;
}

function resolveRoutingTargets({
  email,
  priority = null,
  roles = [],
  rules = [],
  fallbackNumber = ''
}) {
  const roleById = new Map();
  for (const role of roles || []) {
    if (role && role.enabled && role.whatsappNumber) {
      roleById.set(role.id, role);
    }
  }

  const sortedRules = [...(rules || [])].sort(
    (a, b) => (a.priorityOrder || 0) - (b.priorityOrder || 0) || (a.id || 0) - (b.id || 0)
  );

  const matchedTargets = [];
  const seenNumbers = new Set();

  for (const rule of sortedRules) {
    const role = roleById.get(rule.roleId);
    if (!role) continue;
    if (!ruleMatchesEmail(rule, email, priority)) continue;

    const normalizedNum = String(role.whatsappNumber).replace(/\s+/g, '');
    if (!seenNumbers.has(normalizedNum)) {
      seenNumbers.add(normalizedNum);
      matchedTargets.push({
        roleId: role.id,
        roleName: role.roleName,
        whatsappNumber: role.whatsappNumber
      });
    }
  }

  if (matchedTargets.length > 0) {
    return {
      targets: matchedTargets,
      matchedRoleLabel: matchedTargets.map((t) => t.roleName).join(', ').slice(0, 100)
    };
  }

  // Fallback to default role if enabled, else user's own WhatsApp number
  const defaultRole = (roles || []).find(
    (r) => r && r.enabled && r.isDefault && r.whatsappNumber
  );
  if (defaultRole) {
    return {
      targets: [
        {
          roleId: defaultRole.id,
          roleName: defaultRole.roleName,
          whatsappNumber: defaultRole.whatsappNumber
        }
      ],
      matchedRoleLabel: String(defaultRole.roleName).slice(0, 100)
    };
  }

  const cleanFallback = String(fallbackNumber || '').trim();
  return {
    targets: cleanFallback
      ? [{ roleId: null, roleName: null, whatsappNumber: cleanFallback }]
      : [],
    matchedRoleLabel: null
  };
}

module.exports = {
  extractSenderEmail,
  extractSenderDomain,
  ruleMatchesEmail,
  resolveRoutingTargets
};