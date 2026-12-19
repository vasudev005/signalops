const alertService = require('../services/alertService');
const { sendSuccess } = require('../utils/response');

async function ingestAlert(req, res, next) {
  try {
    const result = await alertService.processAlertIngestion({
      organization: req.organization,
      service: req.service,
      payload: req.body,
      actorType: 'SERVICE_API',
      actor: null
    });

    const statusCode = result.idempotent || result.deduplicated ? 200 : 201;
    let message = 'Alert ingested successfully';
    if (result.idempotent) {
      message = 'Alert already processed (idempotent replay)';
    } else if (result.deduplicated) {
      message = 'Alert deduplicated into existing active alert group';
    }

    return sendSuccess(res, {
      statusCode,
      message,
      data: {
        alert: result.alert,
        alertEvent: result.alertEvent,
        incidentId: result.incidentId,
        deduplicated: result.deduplicated,
        idempotent: result.idempotent
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function submitManualAlert(req, res, next) {
  try {
    const result = await alertService.submitManualAlert({
      organization: req.organization,
      actor: req.user,
      payload: req.body
    });

    return sendSuccess(res, {
      statusCode: result.deduplicated || result.idempotent ? 200 : 201,
      message: result.deduplicated
        ? 'Manual alert deduplicated into existing alert group'
        : 'Manual alert submitted successfully',
      data: {
        alert: result.alert,
        alertEvent: result.alertEvent,
        incidentId: result.incidentId,
        deduplicated: result.deduplicated,
        idempotent: result.idempotent
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function listAlerts(req, res, next) {
  try {
    const result = await alertService.listAlerts(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Alerts retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function getAlertById(req, res, next) {
  try {
    const alert = await alertService.getAlertById({
      organizationId: req.organizationId,
      alertId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Alert retrieved',
      data: { alert }
    });
  } catch (err) {
    return next(err);
  }
}

async function getAlertEvents(req, res, next) {
  try {
    const result = await alertService.listAlertEvents({
      organizationId: req.organizationId,
      alertId: req.params.id,
      query: req.query
    });
    return sendSuccess(res, {
      message: 'Alert events retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  ingestAlert,
  submitManualAlert,
  listAlerts,
  getAlertById,
  getAlertEvents
};
