const organizationService = require('../services/organizationService');
const { sendSuccess } = require('../utils/response');

async function getCurrentOrganization(req, res, next) {
  try {
    const org = await organizationService.getCurrentOrganization(req.organizationId);
    return sendSuccess(res, {
      message: 'Organization retrieved',
      data: { organization: org }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCurrentOrganization(req, res, next) {
  try {
    const org = await organizationService.updateCurrentOrganization({
      organizationId: req.organizationId,
      actor: req.user,
      payload: req.body
    });
    return sendSuccess(res, {
      message: 'Organization updated successfully',
      data: { organization: org }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCurrentOrganization,
  updateCurrentOrganization
};
