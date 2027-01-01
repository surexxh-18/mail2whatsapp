const whitelistStore = require('../services/whitelistStore');
const { AppError } = require('../middleware/errorHandler');

async function getWhitelist(req, res) {
  const rules = whitelistStore.listRules({ userId: req.user.id });
  res.status(200).json({
    success: true,
    data: { rules }
  });
}

async function createWhitelistRule(req, res) {
  const { type, value } = req.body || {};
  try {
    const rule = whitelistStore.addRule({
      userId: req.user.id,
      type,
      value
    });
    res.status(201).json({
      success: true,
      data: { rule }
    });
  } catch (err) {
    throw new AppError(err.message || 'Invalid whitelist rule.', 400);
  }
}

async function deleteWhitelistRule(req, res) {
  const id = String(req.params.id || '').trim();
  if (!id) {
    throw new AppError('Whitelist rule ID is required.', 400);
  }
  const deleted = whitelistStore.removeRule(id, { userId: req.user.id });
  if (!deleted) {
    throw new AppError('Whitelist rule not found.', 404);
  }
  res.status(200).json({
    success: true,
    data: { deleted: true, id }
  });
}

module.exports = {
  getWhitelist,
  createWhitelistRule,
  deleteWhitelistRule
};