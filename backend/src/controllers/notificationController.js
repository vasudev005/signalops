const notificationService = require('../services/notificationService');
const { sendSuccess } = require('../utils/response');

async function listNotifications(req, res, next) {
  try {
    const result = await notificationService.listNotifications({
      organizationId: req.organizationId,
      userId: req.user._id,
      query: req.query
    });
    return sendSuccess(res, {
      message: 'Notifications retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function markRead(req, res, next) {
  try {
    const notification = await notificationService.markNotificationRead({
      organizationId: req.organizationId,
      userId: req.user._id,
      notificationId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Notification marked as read',
      data: { notification }
    });
  } catch (err) {
    return next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const result = await notificationService.markAllNotificationsRead({
      organizationId: req.organizationId,
      userId: req.user._id
    });
    return sendSuccess(res, {
      message: 'All notifications marked as read',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  markRead,
  markAllRead
};
