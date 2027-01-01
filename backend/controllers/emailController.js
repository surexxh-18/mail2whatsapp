const emailProcessor = require('../services/emailProcessor');

async function checkEmails(req, res) {
  const summary = await emailProcessor.checkUserEmails(req.user.id);
  res.status(200).json({
    success: true,
    data: summary
  });
}

module.exports = {
  checkEmails
};
