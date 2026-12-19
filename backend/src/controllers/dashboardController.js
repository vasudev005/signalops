const dashboardService = require('../services/dashboardService');
const { sendSuccess } = require('../utils/response');

async function getStats(req, res, next) {
  try {
    const stats = await dashboardService.getDashboardStats(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Dashboard statistics retrieved',
      data: stats
    });
  } catch (err) {
    return next(err);
  }
}

async function getTrends(req, res, next) {
  try {
    const trends = await dashboardService.getDashboardTrends(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Dashboard trends retrieved',
      data: trends
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getStats,
  getTrends
};
