const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const { recordAudit } = require('./auditService');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errors');
const { parsePagination, buildPaginationMeta, parseSort } = require('../utils/pagination');

function getBcryptRounds() {
  return process.env.NODE_ENV === 'test' ? 8 : 12;
}

async function listUsers(organizationId, query = {}) {
  const filter = { organizationId };

  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
      { jobTitle: { $regex: escaped, $options: 'i' } }
    ];
  }

  const { page, limit, skip } = parsePagination(query);
  const sort = parseSort(query.sort, ['name', 'email', 'role', 'status', 'createdAt', 'lastLoginAt'], {
    createdAt: -1
  });

  const [users, total] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);

  return {
    items: users.map((u) => u.toSafeObject()),
    pagination: buildPaginationMeta(total, page, limit)
  };
}

async function createUser({ organizationId, actor, payload }) {
  const existing = await User.findOne({ email: payload.email });
  if (existing) {
    throw new ConflictError('A user with this email already exists', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(payload.password, getBcryptRounds());
  const user = await User.create({
    organizationId,
    name: payload.name,
    email: payload.email,
    passwordHash,
    role: payload.role,
    status: USER_STATUS.ACTIVE,
    jobTitle: payload.jobTitle || '',
    skills: payload.skills || []
  });

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'USER_CREATED',
    resourceType: 'USER',
    resourceId: user._id.toString(),
    description: `Created ${user.role} account for ${user.email}`,
    metadata: { email: user.email, role: user.role }
  });

  return user.toSafeObject();
}

async function getUserById({ organizationId, userId }) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new NotFoundError('User not found');
  }
  const user = await User.findOne({ _id: userId, organizationId });
  if (!user) {
    throw new NotFoundError('User not found');
  }
  return user.toSafeObject();
}

async function updateUser({ organizationId, actor, userId, payload }) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new NotFoundError('User not found');
  }
  const user = await User.findOne({ _id: userId, organizationId });
  if (!user) {
    throw new NotFoundError('User not found');
  }

  // Prevent demoting or deactivating the last active ADMIN in the organization
  const isRemovingAdminPrivileges =
    user.role === ROLES.ADMIN &&
    user.status === USER_STATUS.ACTIVE &&
    ((payload.role && payload.role !== ROLES.ADMIN) ||
      (payload.status && payload.status !== USER_STATUS.ACTIVE));

  if (isRemovingAdminPrivileges) {
    const otherActiveAdmins = await User.countDocuments({
      organizationId,
      role: ROLES.ADMIN,
      status: USER_STATUS.ACTIVE,
      _id: { $ne: user._id }
    });
    if (otherActiveAdmins === 0) {
      throw new ValidationError('Cannot remove or deactivate the last active administrator');
    }
  }

  let invalidateSessions = false;
  if (payload.name !== undefined) user.name = payload.name;
  if (payload.jobTitle !== undefined) user.jobTitle = payload.jobTitle;
  if (payload.skills !== undefined) user.skills = payload.skills;

  if (payload.role !== undefined && payload.role !== user.role) {
    user.role = payload.role;
    invalidateSessions = true;
  }

  if (payload.status !== undefined && payload.status !== user.status) {
    user.status = payload.status;
    if (payload.status === USER_STATUS.INACTIVE) {
      invalidateSessions = true;
    }
  }

  if (payload.password !== undefined) {
    user.passwordHash = await bcrypt.hash(payload.password, getBcryptRounds());
    invalidateSessions = true;
  }

  if (invalidateSessions) {
    user.tokenVersion += 1;
  }

  await user.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'USER_UPDATED',
    resourceType: 'USER',
    resourceId: user._id.toString(),
    description: `Updated user ${user.email}`,
    metadata: {
      updatedFields: Object.keys(payload).filter((k) => k !== 'password'),
      role: user.role,
      status: user.status
    }
  });

  return user.toSafeObject();
}

async function listEngineers(organizationId, query = {}) {
  const filter = {
    organizationId,
    role: { $in: [ROLES.ENGINEER, ROLES.MANAGER, ROLES.ADMIN] }
  };

  if (query.onlyEngineers === 'true') {
    filter.role = ROLES.ENGINEER;
  }
  if (query.status) {
    filter.status = query.status;
  }

  const users = await User.find(filter).sort({ name: 1 });

  // Incident model is loaded lazily to avoid circular dependencies before Phase 4
  let workloadMap = new Map();
  if (mongoose.models.Incident) {
    const Incident = mongoose.models.Incident;
    const stats = await Incident.aggregate([
      {
        $match: {
          organizationId: new mongoose.Types.ObjectId(organizationId),
          assignedTo: { $ne: null }
        }
      },
      {
        $group: {
          _id: '$assignedTo',
          activeCount: {
            $sum: { $cond: [{ $ne: ['$status', 'RESOLVED'] }, 1, 0] }
          },
          resolvedCount: {
            $sum: { $cond: [{ $eq: ['$status', 'RESOLVED'] }, 1, 0] }
          },
          criticalActiveCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$status', 'RESOLVED'] },
                    { $eq: ['$priority', 'P1'] }
                  ]
                },
                1,
                0
              ]
            }
          }
        }
      }
    ]);
    workloadMap = new Map(stats.map((row) => [row._id.toString(), row]));
  }

  return users.map((u) => {
    const safe = u.toSafeObject();
    const wl = workloadMap.get(safe.id) || {
      activeCount: 0,
      resolvedCount: 0,
      criticalActiveCount: 0
    };
    return {
      ...safe,
      workload: {
        activeIncidents: wl.activeCount,
        resolvedIncidents: wl.resolvedCount,
        criticalActiveIncidents: wl.criticalActiveCount
      }
    };
  });
}

module.exports = {
  listUsers,
  createUser,
  getUserById,
  updateUser,
  listEngineers
};
