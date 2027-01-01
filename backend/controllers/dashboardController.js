const notificationRepository = require('../repositories/notificationRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const preferenceRepository = require('../repositories/preferenceRepository');

async function getSummary(req, res) {
  const [summary, gmailConnected, preferences, recent] = await Promise.all([
    notificationRepository.getSummaryByUserId(req.user.id),
    gmailTokenRepository.hasToken(req.user.id),
    preferenceRepository.findByUserId(req.user.id),
    notificationRepository.findByUserId(req.user.id, { limit: 5, offset: 0 })
  ]);

  res.status(200).json({
    success: true,
    data: {
      gmailConnected,
      summary,
      preferences,
      recentNotifications: recent.items
    }
  });
}

module.exports = {
  getSummary
};
