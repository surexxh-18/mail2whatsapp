const db = require('../config/db');

function formatRole(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    roleName: row.role_name,
    whatsappNumber: row.whatsapp_number,
    isDefault: Boolean(row.is_default),
    enabled: Boolean(row.enabled),
    createdAt: row.created_at
  };
}

function formatRule(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    roleId: row.role_id,
    roleName: row.role_name || null,
    matchType: row.match_type,
    matchValue: row.match_value,
    priorityOrder: Number(row.priority_order || 0),
    enabled: Boolean(row.enabled),
    createdAt: row.created_at
  };
}

async function listRoles(userId) {
  const rows = await db.query(
    `SELECT id, user_id, role_name, whatsapp_number, is_default, enabled, created_at
     FROM routing_roles
     WHERE user_id = ?
     ORDER BY is_default DESC, id ASC`,
    [userId]
  );
  return rows.map(formatRole);
}

async function findRoleByIdForUser(id, userId) {
  const rows = await db.query(
    `SELECT id, user_id, role_name, whatsapp_number, is_default, enabled, created_at
     FROM routing_roles
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [id, userId]
  );
  return formatRole(rows[0] || null);
}

async function createRole(userId, { roleName, whatsappNumber, isDefault = false, enabled = true }) {
  if (isDefault) {
    await db.execute('UPDATE routing_roles SET is_default = 0 WHERE user_id = ?', [userId]);
  }
  const result = await db.execute(
    `INSERT INTO routing_roles (user_id, role_name, whatsapp_number, is_default, enabled)
     VALUES (?, ?, ?, ?, ?)`,
    [
      userId,
      String(roleName).trim().slice(0, 100),
      String(whatsappNumber).trim().slice(0, 32),
      isDefault ? 1 : 0,
      enabled ? 1 : 0
    ]
  );
  return findRoleByIdForUser(result.insertId, userId);
}

async function updateRole(id, userId, patch = {}) {
  const current = await findRoleByIdForUser(id, userId);
  if (!current) return null;

  const next = {
    roleName: patch.roleName !== undefined ? String(patch.roleName).trim() : current.roleName,
    whatsappNumber:
      patch.whatsappNumber !== undefined
        ? String(patch.whatsappNumber).trim()
        : current.whatsappNumber,
    isDefault: typeof patch.isDefault === 'boolean' ? patch.isDefault : current.isDefault,
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled
  };

  if (next.isDefault) {
    await db.execute('UPDATE routing_roles SET is_default = 0 WHERE user_id = ? AND id <> ?', [
      userId,
      id
    ]);
  }

  await db.execute(
    `UPDATE routing_roles
     SET role_name = ?, whatsapp_number = ?, is_default = ?, enabled = ?
     WHERE id = ? AND user_id = ?`,
    [
      next.roleName.slice(0, 100),
      next.whatsappNumber.slice(0, 32),
      next.isDefault ? 1 : 0,
      next.enabled ? 1 : 0,
      id,
      userId
    ]
  );
  return findRoleByIdForUser(id, userId);
}

async function deleteRole(id, userId) {
  const result = await db.execute('DELETE FROM routing_roles WHERE id = ? AND user_id = ?', [
    id,
    userId
  ]);
  return result.affectedRows > 0;
}

async function listRules(userId) {
  const rows = await db.query(
    `SELECT r.id, r.user_id, r.role_id, rr.role_name, r.match_type, r.match_value,
            r.priority_order, r.enabled, r.created_at
     FROM routing_rules r
     INNER JOIN routing_roles rr ON rr.id = r.role_id
     WHERE r.user_id = ?
     ORDER BY r.priority_order ASC, r.id ASC`,
    [userId]
  );
  return rows.map(formatRule);
}

async function findRuleByIdForUser(id, userId) {
  const rows = await db.query(
    `SELECT r.id, r.user_id, r.role_id, rr.role_name, r.match_type, r.match_value,
            r.priority_order, r.enabled, r.created_at
     FROM routing_rules r
     INNER JOIN routing_roles rr ON rr.id = r.role_id
     WHERE r.id = ? AND r.user_id = ?
     LIMIT 1`,
    [id, userId]
  );
  return formatRule(rows[0] || null);
}

async function createRule(
  userId,
  { roleId, matchType, matchValue, priorityOrder = 0, enabled = true }
) {
  const result = await db.execute(
    `INSERT INTO routing_rules (user_id, role_id, match_type, match_value, priority_order, enabled)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      userId,
      Number(roleId),
      String(matchType).trim().toLowerCase(),
      String(matchValue).trim().slice(0, 255),
      Number(priorityOrder) || 0,
      enabled ? 1 : 0
    ]
  );
  return findRuleByIdForUser(result.insertId, userId);
}

async function updateRule(id, userId, patch = {}) {
  const current = await findRuleByIdForUser(id, userId);
  if (!current) return null;

  const next = {
    roleId: patch.roleId !== undefined ? Number(patch.roleId) : current.roleId,
    matchType:
      patch.matchType !== undefined
        ? String(patch.matchType).trim().toLowerCase()
        : current.matchType,
    matchValue:
      patch.matchValue !== undefined ? String(patch.matchValue).trim() : current.matchValue,
    priorityOrder:
      patch.priorityOrder !== undefined ? Number(patch.priorityOrder) || 0 : current.priorityOrder,
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled
  };

  await db.execute(
    `UPDATE routing_rules
     SET role_id = ?, match_type = ?, match_value = ?, priority_order = ?, enabled = ?
     WHERE id = ? AND user_id = ?`,
    [
      next.roleId,
      next.matchType,
      next.matchValue.slice(0, 255),
      next.priorityOrder,
      next.enabled ? 1 : 0,
      id,
      userId
    ]
  );
  return findRuleByIdForUser(id, userId);
}

async function deleteRule(id, userId) {
  const result = await db.execute('DELETE FROM routing_rules WHERE id = ? AND user_id = ?', [
    id,
    userId
  ]);
  return result.affectedRows > 0;
}

module.exports = {
  listRoles,
  findRoleByIdForUser,
  createRole,
  updateRole,
  deleteRole,
  listRules,
  findRuleByIdForUser,
  createRule,
  updateRule,
  deleteRule
};