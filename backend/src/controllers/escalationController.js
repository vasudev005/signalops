const escalationService = require('../services/escalationService');
const { sendSuccess } = require('../utils/response');

async function listPolicies(req, res, next) {
  try {
    const items = await escalationService.listPolicies(req.organizationId);
    return sendSuccess(res, {
      message: 'Escalation policies retrieved',
      data: { items }
    });
  } catch (err) {
    return next(err);
  }
}

async function createPolicy(req, res, next) {
  try {
    const policy = await escalationService.createPolicy({
      organizationId: req.organizationId,
      actor: req.user,
      payload: req.body
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Escalation policy created successfully',
      data: { policy }
    });
  } catch (err) {
    return next(err);
  }
}

async function updatePolicy(req, res, next) {
  try {
    const policy = await escalationService.updatePolicy({
      organizationId: req.organizationId,
      actor: req.user,
      policyId: req.params.id,
      payload: req.body
    });
    return sendSuccess(res, {
      message: 'Escalation policy updated successfully',
      data: { policy }
    });
  } catch (err) {
    return next(err);
  }
}

async function checkEscalations(req, res, next) {
  try {
    const result = await escalationService.evaluateEscalations({
      organizationId: req.organizationId,
      actor: req.user
    });
    return sendSuccess(res, {
      message: `Escalation check completed (${result.escalatedCount} escalated)`,
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listPolicies,
  createPolicy,
  updatePolicy,
  checkEscalations
};
