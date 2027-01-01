const express = require('express');
const whitelistController = require('../controllers/whitelistController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', whitelistController.getWhitelist);
router.post('/', whitelistController.createWhitelistRule);
router.delete('/:id', whitelistController.deleteWhitelistRule);

module.exports = router;