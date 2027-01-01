const express = require('express');
const routingController = require('../controllers/routingController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/roles', routingController.getRoles);
router.post('/roles', routingController.createRole);
router.put('/roles/:id', routingController.updateRole);
router.delete('/roles/:id', routingController.deleteRole);

router.get('/rules', routingController.getRules);
router.post('/rules', routingController.createRule);
router.put('/rules/:id', routingController.updateRule);
router.delete('/rules/:id', routingController.deleteRule);

module.exports = router;