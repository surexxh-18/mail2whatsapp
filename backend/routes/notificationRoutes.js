const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', notificationController.listNotifications);
router.get('/export', notificationController.exportNotifications);
router.post('/test', notificationController.sendTestAlert);
router.post('/:id/retry', notificationController.retryNotification);

module.exports = router;
