const express = require('express');
const gmailController = require('../controllers/gmailController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/connect-url', authenticate, gmailController.getConnectUrl);
router.get('/callback', gmailController.handleCallback);
router.delete('/disconnect', authenticate, gmailController.disconnectGmail);

module.exports = router;
