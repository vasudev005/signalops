const express = require('express');
const escalationController = require('../controllers/escalationController');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLES } = require('../utils/constants');

const router = express.Router();

router.use(authenticate);

router.post(
  '/check',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  escalationController.checkEscalations
);

module.exports = router;
