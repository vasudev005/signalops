const express = require('express');
const incidentController = require('../controllers/incidentController');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  assignIncidentSchema,
  acknowledgeIncidentSchema,
  updateIncidentStatusSchema,
  resolveIncidentSchema,
  listIncidentsQuerySchema
} = require('../validators/incidentValidators');

const router = express.Router();

router.use(authenticate);

router.get('/', validate(listIncidentsQuerySchema, 'query'), incidentController.listIncidents);
router.get('/:id', incidentController.getIncidentById);
router.get('/:id/recommendations', incidentController.getRecommendations);
router.patch('/:id/assign', validate(assignIncidentSchema), incidentController.assignIncident);
router.patch('/:id/acknowledge', validate(acknowledgeIncidentSchema), incidentController.acknowledgeIncident);
router.patch('/:id/status', validate(updateIncidentStatusSchema), incidentController.updateIncidentStatus);
router.patch('/:id/resolve', validate(resolveIncidentSchema), incidentController.resolveIncident);

module.exports = router;
