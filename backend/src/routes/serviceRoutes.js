const express = require('express');
const serviceController = require('../controllers/serviceController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  createServiceSchema,
  updateServiceSchema,
  listServicesQuerySchema
} = require('../validators/serviceValidators');
const { ROLES } = require('../utils/constants');

const router = express.Router();

router.use(authenticate);

router.get('/', validate(listServicesQuerySchema, 'query'), serviceController.listServices);
router.post(
  '/',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  validate(createServiceSchema),
  serviceController.createService
);
router.get('/:id', serviceController.getServiceById);
router.patch(
  '/:id',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  validate(updateServiceSchema),
  serviceController.updateService
);
router.delete('/:id', authorize(ROLES.ADMIN, ROLES.MANAGER), serviceController.deleteService);
router.post(
  '/:id/rotate-key',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  serviceController.rotateServiceKey
);

module.exports = router;
