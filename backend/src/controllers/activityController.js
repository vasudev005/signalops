const activityService = require('../services/activityService');
const { sendSuccess } = require('../utils/response');

async function listActivityLogs(req, res, next) {
  try {
    const result = await activityService.listActivityLogs(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Activity logs retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listActivityLogs
};
