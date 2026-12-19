
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const incidentService = require('./incidentService');
const { ROLES, USER_STATUS, NOTIFICATION_TYPES } = require('../utils/constants');
const { NotFoundError } = require('../utils/errors');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

async function createNotificationsForUsers({
  organizationId,
  recipientIds = [],
  type,
  title,
  message,
  incidentId = null,
  alertId = null
}) {
  // Support both MongoDB ObjectIds and populated User objects.
  const normalizedIds = recipientIds
    .filter(Boolean)
    .map((recipient) => {
      const id = recipient?._id ?? recipient;
      return id.toString();
    });

  // Remove duplicate recipients.
  const uniqueIds = [...new Set(normalizedIds)];

  if (uniqueIds.length === 0) {
    return [];
  }

  // Validate recipient IDs before inserting notifications.
  const invalidIds = uniqueIds.filter(
    (id) => !mongoose.Types.ObjectId.isValid(id)
  );

  if (invalidIds.length > 0) {
    throw new Error(
      `Invalid notification recipient IDs: ${invalidIds.join(', ')}`
    );
  }

  const docs = uniqueIds.map((recipientId) => ({
    organizationId,
    recipientId,
    type,
    title,
    message,
    incidentId,
    alertId
  }));

  return Notification.insertMany(docs);
}

async function handleIncidentNotificationEvent({
  organizationId,
  type,
  incident,
  service = null,
  recipientIds = null,
  actorId = null,
  title,
  message
}) {
  let targets = [];

  if (Array.isArray(recipientIds) && recipientIds.length > 0) {
    targets = recipientIds;
  } else if (type === NOTIFICATION_TYPES.CRITICAL_INCIDENT) {
    const managersAndAdmins = await User.find({
      organizationId,
      status: USER_STATUS.ACTIVE,
      role: { $in: [ROLES.ADMIN, ROLES.MANAGER] }
    }).select('_id');

    targets = managersAndAdmins.map((user) => user._id);

    if (service?.ownerId) {
      targets.push(service.ownerId);
    }
  } else {
    if (incident?.assignedTo) {
      targets.push(incident.assignedTo);
    }

    if (service?.ownerId) {
      targets.push(service.ownerId);
    }

    if (actorId) {
      targets = targets.filter((recipient) => {
        const recipientId = recipient?._id ?? recipient;
        return recipientId.toString() !== actorId.toString();
      });
    }
  }

  return createNotificationsForUsers({
    organizationId,
    recipientIds: targets,
    type,
    title,
    message,
    incidentId: incident?._id ?? null
  });
}

// Register notification hook with incidentService.
incidentService.registerNotificationHook(handleIncidentNotificationEvent);

async function listNotifications({ organizationId, userId, query = {} }) {
  const unreadOnly = query.unreadOnly === 'true';
  const filter = {
    organizationId,
    recipientId: userId
  };

  if (unreadOnly) {
    filter.isRead = false;
  }

  const { page, limit, skip } = parsePagination(query, { limit: 25 });
  const unreadFilter = { organizationId, recipientId: userId, isRead: false };
  const unreadCountQuery = Notification.countDocuments(unreadFilter).exec();
  const totalCountQuery = unreadOnly
    ? unreadCountQuery
    : Notification.countDocuments(filter).exec();

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate('incidentId', 'incidentNumber title priority status')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .exec(),
    totalCountQuery,
    unreadCountQuery
  ]);

  return {
    items,
    unreadCount,
    pagination: buildPaginationMeta(total, page, limit)
  };
}

async function markNotificationRead({
  organizationId,
  userId,
  notificationId
}) {
  if (!mongoose.Types.ObjectId.isValid(notificationId)) {
    throw new NotFoundError('Notification not found');
  }

  const notification = await Notification.findOneAndUpdate(
    {
      _id: notificationId,
      organizationId,
      recipientId: userId
    },
    {
      $set: {
        isRead: true,
        readAt: new Date()
      }
    },
    { new: true }
  );

  if (!notification) {
    throw new NotFoundError('Notification not found');
  }

  return notification;
}

async function markAllNotificationsRead({ organizationId, userId }) {
  const result = await Notification.updateMany(
    {
      organizationId,
      recipientId: userId,
      isRead: false
    },
    {
      $set: {
        isRead: true,
        readAt: new Date()
      }
    }
  );

  return {
    modifiedCount: result.modifiedCount || 0
  };
}

module.exports = {
  createNotificationsForUsers,
  handleIncidentNotificationEvent,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
};
