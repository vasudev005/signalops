const express = require('express');
const organizationController = require('../controllers/organizationController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { updateOrganizationSchema } = require('../validators/organizationValidators');
const { ROLES } = require('../utils/constants');

const router = express.Router();

router.use(authenticate);

router.get('/current', organizationController.getCurrentOrganization);
router.patch(
  '/current',
  authorize(ROLES.ADMIN),
  validate(updateOrganizationSchema),
  organizationController.updateCurrentOrganization
);

module.exports = router;
