const analyticsService = require('../services/analyticsService');

async function getAnalyticsSummary(req, res) {
  const data = await analyticsService.buildAnalyticsSummary(req.user.id);
  res.status(200).json({
    success: true,
    data
  });
}

module.exports = {
  getAnalyticsSummary
};