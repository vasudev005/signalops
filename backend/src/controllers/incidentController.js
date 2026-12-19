const incidentService = require('../services/incidentService');
const { sendSuccess } = require('../utils/response');

async function listIncidents(req, res, next) {
  try {
    const result = await incidentService.listIncidents(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Incidents retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function getIncidentById(req, res, next) {
  try {
    const result = await incidentService.getIncidentById({
      organizationId: req.organizationId,
      incidentId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Incident retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function getRecommendations(req, res, next) {
  try {
    const items = await incidentService.getAssignmentRecommendations({
      organizationId: req.organizationId,
      incidentId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Assignment recommendations retrieved',
      data: { items }
    });
  } catch (err) {
    return next(err);
  }
}

async function assignIncident(req, res, next) {
  try {
    const incident = await incidentService.assignIncident({
      organizationId: req.organizationId,
      actor: req.user,
      incidentId: req.params.id,
      assigneeId: req.body.assigneeId
    });
    return sendSuccess(res, {
      message: 'Incident assigned successfully',
      data: { incident }
    });
  } catch (err) {
    return next(err);
  }
}

async function acknowledgeIncident(req, res, next) {
  try {
    const incident = await incidentService.acknowledgeIncident({
      organizationId: req.organizationId,
      actor: req.user,
      incidentId: req.params.id,
      note: req.body.note
    });
    return sendSuccess(res, {
      message: 'Incident acknowledged successfully',
      data: { incident }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateIncidentStatus(req, res, next) {
  try {
    const incident = await incidentService.updateIncidentStatus({
      organizationId: req.organizationId,
      actor: req.user,
      incidentId: req.params.id,
      status: req.body.status,
      note: req.body.note
    });
    return sendSuccess(res, {
      message: 'Incident status updated successfully',
      data: { incident }
    });
  } catch (err) {
    return next(err);
  }
}

async function resolveIncident(req, res, next) {
  try {
    const incident = await incidentService.resolveIncident({
      organizationId: req.organizationId,
      actor: req.user,
      incidentId: req.params.id,
      resolutionNotes: req.body.resolutionNotes
    });
    return sendSuccess(res, {
      message: 'Incident resolved successfully',
      data: { incident }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listIncidents,
  getIncidentById,
  getRecommendations,
  assignIncident,
  acknowledgeIncident,
  updateIncidentStatus,
  resolveIncident
};
