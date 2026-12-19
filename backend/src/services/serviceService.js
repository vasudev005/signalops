const mongoose = require('mongoose');
const Service = require('../models/Service');
const User = require('../models/User');
const Alert = require('../models/Alert');
const { recordAudit } = require('./auditService');
const { generateServiceApiKey } = require('../utils/crypto');
const { SERVICE_STATUS } = require('../utils/constants');
const { NotFoundError, ValidationError, ConflictError } = require('../utils/errors');
const { parsePagination, buildPaginationMeta, parseSort } = require('../utils/pagination');

async function validateOwnerInOrg(organizationId, ownerId) {
  if (!ownerId) return null;
  const owner = await User.findOne({ _id: ownerId, organizationId });
  if (!owner) {
    throw new ValidationError('Assigned service owner does not exist in this organization');
  }
  return owner;
}

async function createService({ organizationId, actor, payload }) {
  await validateOwnerInOrg(organizationId, payload.ownerId);

  const existing = await Service.findOne({ organizationId, name: payload.name });
  if (existing) {
    throw new ConflictError('A service with this name already exists in your organization');
  }

  const { fullKey, prefix, hash } = generateServiceApiKey();

  const service = await Service.create({
    organizationId,
    name: payload.name,
    description: payload.description || '',
    environment: payload.environment,
    criticality: payload.criticality,
    ownerId: payload.ownerId || null,
    status: SERVICE_STATUS.ACTIVE,
    ingestKeyPrefix: prefix,
    ingestKeyHash: hash,
    ingestKeyLastRotatedAt: new Date()
  });

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'SERVICE_CREATED',
    resourceType: 'SERVICE',
    resourceId: service._id.toString(),
    description: `Registered service "${service.name}" (${service.environment}, ${service.criticality})`,
    metadata: {
      environment: service.environment,
      criticality: service.criticality
    }
  });

  const populated = await Service.findById(service._id).populate('ownerId', 'name email role jobTitle');
  return {
    service: populated,
    ingestKey: fullKey
  };
}

async function listServices(organizationId, query = {}) {
  const filter = { organizationId };
  if (query.environment) filter.environment = query.environment;
  if (query.criticality) filter.criticality = query.criticality;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } }
    ];
  }

  const { page, limit, skip } = parsePagination(query);
  const sort = parseSort(query.sort, ['name', 'environment', 'criticality', 'status', 'createdAt'], {
    createdAt: -1
  });

  const [services, total] = await Promise.all([
    Service.find(filter)
      .populate('ownerId', 'name email role jobTitle')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Service.countDocuments(filter)
  ]);

  return {
    items: services,
    pagination: buildPaginationMeta(total, page, limit)
  };
}

async function getServiceById({ organizationId, serviceId }) {
  if (!mongoose.Types.ObjectId.isValid(serviceId)) {
    throw new NotFoundError('Service not found');
  }

  const service = await Service.findOne({ _id: serviceId, organizationId }).populate(
    'ownerId',
    'name email role jobTitle'
  );
  if (!service) {
    throw new NotFoundError('Service not found');
  }

  const activeAlertCount = await Alert.countDocuments({
    organizationId,
    serviceId: service._id,
    status: { $ne: 'RESOLVED' }
  });

  let openIncidentCount = 0;
  if (mongoose.models.Incident) {
    openIncidentCount = await mongoose.models.Incident.countDocuments({
      organizationId,
      serviceId: service._id,
      status: { $ne: 'RESOLVED' }
    });
  }

  return {
    service,
    summary: {
      activeAlerts: activeAlertCount,
      openIncidents: openIncidentCount
    }
  };
}

async function updateService({ organizationId, actor, serviceId, payload }) {
  if (!mongoose.Types.ObjectId.isValid(serviceId)) {
    throw new NotFoundError('Service not found');
  }

  const service = await Service.findOne({ _id: serviceId, organizationId });
  if (!service) {
    throw new NotFoundError('Service not found');
  }

  if (payload.ownerId !== undefined) {
    await validateOwnerInOrg(organizationId, payload.ownerId);
    service.ownerId = payload.ownerId;
  }
  if (payload.name !== undefined) service.name = payload.name;
  if (payload.description !== undefined) service.description = payload.description;
  if (payload.environment !== undefined) service.environment = payload.environment;
  if (payload.criticality !== undefined) service.criticality = payload.criticality;
  if (payload.status !== undefined) service.status = payload.status;

  await service.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'SERVICE_UPDATED',
    resourceType: 'SERVICE',
    resourceId: service._id.toString(),
    description: `Updated service "${service.name}"`,
    metadata: { updatedFields: Object.keys(payload), status: service.status }
  });

  return Service.findById(service._id).populate('ownerId', 'name email role jobTitle');
}

async function deactivateService({ organizationId, actor, serviceId }) {
  if (!mongoose.Types.ObjectId.isValid(serviceId)) {
    throw new NotFoundError('Service not found');
  }

  const service = await Service.findOne({ _id: serviceId, organizationId });
  if (!service) {
    throw new NotFoundError('Service not found');
  }

  service.status = SERVICE_STATUS.INACTIVE;
  await service.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'SERVICE_DEACTIVATED',
    resourceType: 'SERVICE',
    resourceId: service._id.toString(),
    description: `Deactivated service "${service.name}"`
  });

  return Service.findById(service._id).populate('ownerId', 'name email role jobTitle');
}

async function rotateServiceKey({ organizationId, actor, serviceId }) {
  if (!mongoose.Types.ObjectId.isValid(serviceId)) {
    throw new NotFoundError('Service not found');
  }

  const service = await Service.findOne({ _id: serviceId, organizationId });
  if (!service) {
    throw new NotFoundError('Service not found');
  }

  const { fullKey, prefix, hash } = generateServiceApiKey();
  service.ingestKeyPrefix = prefix;
  service.ingestKeyHash = hash;
  service.ingestKeyLastRotatedAt = new Date();
  await service.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'SERVICE_KEY_ROTATED',
    resourceType: 'SERVICE',
    resourceId: service._id.toString(),
    description: `Rotated ingestion API key for service "${service.name}"`,
    metadata: { prefix }
  });

  return {
    service: await Service.findById(service._id).populate('ownerId', 'name email role jobTitle'),
    ingestKey: fullKey
  };
}

module.exports = {
  createService,
  listServices,
  getServiceById,
  updateService,
  deactivateService,
  rotateServiceKey
};
