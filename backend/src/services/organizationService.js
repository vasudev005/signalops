const Organization = require('../models/Organization');
const { recordAudit } = require('./auditService');
const { NotFoundError } = require('../utils/errors');

async function getCurrentOrganization(organizationId) {
  const org = await Organization.findById(organizationId);
  if (!org) {
    throw new NotFoundError('Organization not found');
  }
  return org;
}

async function updateCurrentOrganization({ organizationId, actor, payload }) {
  const org = await Organization.findById(organizationId);
  if (!org) {
    throw new NotFoundError('Organization not found');
  }

  if (payload.name !== undefined) {
    org.name = payload.name;
  }

  if (payload.settings) {
    org.settings = {
      ...org.settings.toObject(),
      ...payload.settings
    };
  }

  await org.save();

  await recordAudit({
    organizationId,
    actorId: actor._id,
    actorType: 'USER',
    actorName: actor.name,
    action: 'ORGANIZATION_UPDATED',
    resourceType: 'ORGANIZATION',
    resourceId: org._id.toString(),
    description: `Updated organization settings for "${org.name}"`,
    metadata: { updatedFields: Object.keys(payload) }
  });

  return org;
}

module.exports = {
  getCurrentOrganization,
  updateCurrentOrganization
};
