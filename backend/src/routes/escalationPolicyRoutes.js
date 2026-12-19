const express = require('express');
const escalationController = require('../controllers/escalationController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { createPolicySchema, updatePolicySchema } = require('../validators/escalationValidators');
const { ROLES } = require('../utils/constants');

const router = express.Router();

router.use(authenticate);

router.get('/', escalationController.listPolicies);
router.post(
  '/',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  validate(createPolicySchema),
  escalationController.createPolicy
);
router.patch(
  '/:id',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  validate(updatePolicySchema),
  escalationController.updatePolicy
);

module.exports = router;
