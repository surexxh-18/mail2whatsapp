const express = require('express');
const emailController = require('../controllers/emailController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/check', authenticate, emailController.checkEmails);

module.exports = router;
