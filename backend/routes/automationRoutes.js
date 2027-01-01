const express = require('express');
const automationController = require('../controllers/automationController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', automationController.getAutomation);
router.put('/', automationController.updateAutomation);
router.post('/telegram/test', automationController.sendTelegramTest);

module.exports = router;
