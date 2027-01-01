const express = require('express');
const whatsappController = require('../controllers/whatsappController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/status', whatsappController.getWhatsAppStatus);
router.get('/logs', whatsappController.getWhatsAppLogs);
router.post('/retry/:id', whatsappController.retryWhatsAppDelivery);

router.get('/connect/status', whatsappController.getConnectStatus);
router.post('/connect/qr', whatsappController.startQrConnect);
router.post('/connect/pairing-code', whatsappController.requestPairingCode);
router.post('/connect/disconnect', whatsappController.disconnectPersonalWhatsApp);

module.exports = router;