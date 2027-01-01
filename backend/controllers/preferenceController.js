const preferenceRepository = require('../repositories/preferenceRepository');
const { AppError } = require('../middleware/errorHandler');

function validateStringArray(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new AppError(`${fieldName} must be an array of strings.`, 400);
  }
  return value.map((item) => String(item).trim()).filter(Boolean);
}

async function getPreferences(req, res) {
  const preferences = await preferenceRepository.findByUserId(req.user.id);
  res.status(200).json({
    success: true,
    data: { preferences }
  });
}

async function updatePreferences(req, res) {
  const { preferredSenders, priorityKeywords, spamKeywords } = req.body || {};

  if (
    preferredSenders === undefined &&
    priorityKeywords === undefined &&
    spamKeywords === undefined
  ) {
    throw new AppError(
      'Provide at least one of preferredSenders, priorityKeywords, or spamKeywords.',
      400
    );
  }

  const current = await preferenceRepository.findByUserId(req.user.id);

  const nextPreferredSenders =
    preferredSenders !== undefined
      ? validateStringArray(preferredSenders, 'preferredSenders')
      : current.preferredSenders;

  const nextPriorityKeywords =
    priorityKeywords !== undefined
      ? validateStringArray(priorityKeywords, 'priorityKeywords')
      : current.priorityKeywords;

  const nextSpamKeywords =
    spamKeywords !== undefined
      ? validateStringArray(spamKeywords, 'spamKeywords')
      : current.spamKeywords;

  const preferences = await preferenceRepository.upsertByUserId(req.user.id, {
    preferredSenders: nextPreferredSenders,
    priorityKeywords: nextPriorityKeywords,
    spamKeywords: nextSpamKeywords
  });

  res.status(200).json({
    success: true,
    data: { preferences }
  });
}

module.exports = {
  getPreferences,
  updatePreferences
};
