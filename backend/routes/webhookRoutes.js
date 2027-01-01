const express = require('express');
const webhookController = require('../controllers/webhookController');

const router = express.Router();

router.get('/whatsapp', webhookController.verifyWhatsApp);
router.post('/whatsapp', webhookController.handleWhatsAppEvent);

module.exports = router;
