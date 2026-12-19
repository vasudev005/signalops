const Service = require('../models/Service');
const Organization = require('../models/Organization');
const { sha256 } = require('../utils/crypto');
const { UnauthorizedError, ForbiddenError } = require('../utils/errors');
const { SERVICE_STATUS } = require('../utils/constants');

function extractServiceKey(req) {
  const headerKey = req.headers['x-service-key'];
  if (headerKey && typeof headerKey === 'string') {
    return headerKey.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('ApiKey ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

async function authenticateServiceIngest(req, _res, next) {
  try {
    const rawKey = extractServiceKey(req);

    if (!rawKey) {
      return next(
        new UnauthorizedError(
          'Service API key is required (X-Service-Key). User JWT credentials cannot be used for ingestion.',
          'SERVICE_KEY_REQUIRED'
        )
      );
    }

    if (!rawKey.startsWith('sops_svc_')) {
      return next(new UnauthorizedError('Invalid service API key format', 'INVALID_SERVICE_KEY'));
    }

    const keyHash = sha256(rawKey);
    const service = await Service.findOne({ ingestKeyHash: keyHash }).select('+ingestKeyHash');

    if (!service) {
      return next(new UnauthorizedError('Invalid service API key', 'INVALID_SERVICE_KEY'));
    }

    if (service.status !== SERVICE_STATUS.ACTIVE) {
      return next(new ForbiddenError('Service is inactive and cannot ingest alerts', 'SERVICE_INACTIVE'));
    }

    const organization = await Organization.findById(service.organizationId);
    if (!organization || organization.status !== 'ACTIVE') {
      return next(new ForbiddenError('Organization is suspended or unavailable', 'ORG_UNAVAILABLE'));
    }

    req.service = service;
    req.organization = organization;
    req.organizationId = organization._id;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  authenticateServiceIngest
};
