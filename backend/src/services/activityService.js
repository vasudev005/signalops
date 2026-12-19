const ActivityLog = require('../models/ActivityLog');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

async function listActivityLogs(organizationId, query = {}) {
  const filter = { organizationId };

  if (query.action) filter.action = query.action;
  if (query.resourceType) filter.resourceType = query.resourceType;
  if (query.resourceId) filter.resourceId = query.resourceId;

  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(query.from);
    if (query.to) filter.createdAt.$lte = new Date(query.to);
  }

  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { description: { $regex: escaped, $options: 'i' } },
      { actorName: { $regex: escaped, $options: 'i' } },
      { action: { $regex: escaped, $options: 'i' } }
    ];
  }

  const { page, limit, skip } = parsePagination(query, { limit: 30 });

  const [items, total] = await Promise.all([
    ActivityLog.find(filter)
      .populate('actorId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    ActivityLog.countDocuments(filter)
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, limit)
  };
}

module.exports = {
  listActivityLogs
};
