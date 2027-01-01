const routingRepository = require('../repositories/routingRepository');
const { AppError } = require('../middleware/errorHandler');

const PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
const VALID_MATCH_TYPES = ['keyword', 'sender', 'domain', 'priority'];

async function getRoles(req, res) {
  const roles = await routingRepository.listRoles(req.user.id);
  res.status(200).json({ success: true, data: { roles } });
}

async function createRole(req, res) {
  const { roleName, whatsappNumber, isDefault = false, enabled = true } = req.body || {};
  if (!roleName || !String(roleName).trim()) {
    throw new AppError('roleName is required.', 400);
  }
  const cleanPhone = String(whatsappNumber || '').trim();
  if (!PHONE_REGEX.test(cleanPhone)) {
    throw new AppError('whatsappNumber must be in E.164 format (e.g. +919876543210).', 400);
  }

  const role = await routingRepository.createRole(req.user.id, {
    roleName: String(roleName).trim(),
    whatsappNumber: cleanPhone,
    isDefault: Boolean(isDefault),
    enabled: Boolean(enabled)
  });
  res.status(201).json({ success: true, data: { role } });
}

async function updateRole(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid role ID.', 400);
  }

  const { roleName, whatsappNumber, isDefault, enabled } = req.body || {};
  if (roleName !== undefined && !String(roleName).trim()) {
    throw new AppError('roleName cannot be empty.', 400);
  }
  if (whatsappNumber !== undefined && !PHONE_REGEX.test(String(whatsappNumber).trim())) {
    throw new AppError('whatsappNumber must be in E.164 format (e.g. +919876543210).', 400);
  }

  const role = await routingRepository.updateRole(id, req.user.id, {
    roleName,
    whatsappNumber,
    isDefault,
    enabled
  });
  if (!role) {
    throw new AppError('Routing role not found.', 404);
  }
  res.status(200).json({ success: true, data: { role } });
}

async function deleteRole(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid role ID.', 400);
  }
  const deleted = await routingRepository.deleteRole(id, req.user.id);
  if (!deleted) {
    throw new AppError('Routing role not found.', 404);
  }
  res.status(200).json({ success: true, data: { deleted: true, id } });
}

async function getRules(req, res) {
  const rules = await routingRepository.listRules(req.user.id);
  res.status(200).json({ success: true, data: { rules } });
}

async function createRule(req, res) {
  const { roleId, matchType, matchValue, priorityOrder = 0, enabled = true } = req.body || {};
  const parsedRoleId = Number(roleId);
  if (!Number.isInteger(parsedRoleId) || parsedRoleId <= 0) {
    throw new AppError('Valid roleId is required.', 400);
  }
  const cleanType = String(matchType || '').trim().toLowerCase();
  if (!VALID_MATCH_TYPES.includes(cleanType)) {
    throw new AppError(`matchType must be one of: ${VALID_MATCH_TYPES.join(', ')}.`, 400);
  }
  if (!matchValue || !String(matchValue).trim()) {
    throw new AppError('matchValue is required.', 400);
  }

  const role = await routingRepository.findRoleByIdForUser(parsedRoleId, req.user.id);
  if (!role) {
    throw new AppError('Target routing role not found.', 404);
  }

  const rule = await routingRepository.createRule(req.user.id, {
    roleId: parsedRoleId,
    matchType: cleanType,
    matchValue: String(matchValue).trim(),
    priorityOrder: Number(priorityOrder) || 0,
    enabled: Boolean(enabled)
  });
  res.status(201).json({ success: true, data: { rule } });
}

async function updateRule(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid rule ID.', 400);
  }

  const { roleId, matchType, matchValue, priorityOrder, enabled } = req.body || {};
  if (roleId !== undefined) {
    const role = await routingRepository.findRoleByIdForUser(Number(roleId), req.user.id);
    if (!role) {
      throw new AppError('Target routing role not found.', 404);
    }
  }
  if (matchType !== undefined && !VALID_MATCH_TYPES.includes(String(matchType).trim().toLowerCase())) {
    throw new AppError(`matchType must be one of: ${VALID_MATCH_TYPES.join(', ')}.`, 400);
  }
  if (matchValue !== undefined && !String(matchValue).trim()) {
    throw new AppError('matchValue cannot be empty.', 400);
  }

  const rule = await routingRepository.updateRule(id, req.user.id, {
    roleId,
    matchType,
    matchValue,
    priorityOrder,
    enabled
  });
  if (!rule) {
    throw new AppError('Routing rule not found.', 404);
  }
  res.status(200).json({ success: true, data: { rule } });
}

async function deleteRule(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid rule ID.', 400);
  }
  const deleted = await routingRepository.deleteRule(id, req.user.id);
  if (!deleted) {
    throw new AppError('Routing rule not found.', 404);
  }
  res.status(200).json({ success: true, data: { deleted: true, id } });
}

module.exports = {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  getRules,
  createRule,
  updateRule,
  deleteRule
};