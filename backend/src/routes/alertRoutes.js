const express = require('express');
const alertController = require('../controllers/alertController');
const { authenticate } = require('../middleware/auth');
const { authenticateServiceIngest } = require('../middleware/serviceAuth');
const { ingestLimiter } = require('../middleware/rateLimiters');
const { validate } = require('../middleware/validate');
const {
  ingestAlertSchema,
  manualAlertSchema,
  listAlertsQuerySchema
} = require('../validators/alertValidators');

const router = express.Router();

// Machine-to-machine alert ingestion authenticated strictly via Service API Key
router.post(
  '/ingest',
  ingestLimiter,
  authenticateServiceIngest,
  validate(ingestAlertSchema),
  alertController.ingestAlert
);

// Authenticated user routes
router.use(authenticate);

router.post('/manual', validate(manualAlertSchema), alertController.submitManualAlert);
router.get('/', validate(listAlertsQuerySchema, 'query'), alertController.listAlerts);
router.get('/:id', alertController.getAlertById);
router.get('/:id/events', alertController.getAlertEvents);

module.exports = router;
