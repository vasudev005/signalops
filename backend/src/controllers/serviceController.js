const serviceService = require('../services/serviceService');
const { sendSuccess } = require('../utils/response');

async function listServices(req, res, next) {
  try {
    const result = await serviceService.listServices(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Services retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function createService(req, res, next) {
  try {
    const result = await serviceService.createService({
      organizationId: req.organizationId,
      actor: req.user,
      payload: req.body
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Service created successfully. Save the ingestion API key now as it will not be shown again.',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function getServiceById(req, res, next) {
  try {
    const result = await serviceService.getServiceById({
      organizationId: req.organizationId,
      serviceId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Service retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function updateService(req, res, next) {
  try {
    const service = await serviceService.updateService({
      organizationId: req.organizationId,
      actor: req.user,
      serviceId: req.params.id,
      payload: req.body
    });
    return sendSuccess(res, {
      message: 'Service updated successfully',
      data: { service }
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteService(req, res, next) {
  try {
    const service = await serviceService.deactivateService({
      organizationId: req.organizationId,
      actor: req.user,
      serviceId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Service deactivated successfully',
      data: { service }
    });
  } catch (err) {
    return next(err);
  }
}

async function rotateServiceKey(req, res, next) {
  try {
    const result = await serviceService.rotateServiceKey({
      organizationId: req.organizationId,
      actor: req.user,
      serviceId: req.params.id
    });
    return sendSuccess(res, {
      message: 'Service ingestion key rotated. Save the new key now as it will not be shown again.',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listServices,
  createService,
  getServiceById,
  updateService,
  deleteService,
  rotateServiceKey
};
