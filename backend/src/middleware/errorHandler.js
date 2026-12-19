const mongoose = require('mongoose');
const { AppError } = require('../utils/errors');
const { sendError } = require('../utils/response');

function notFoundHandler(req, res) {
  return sendError(res, {
    statusCode: 404,
    message: `Route ${req.method} ${req.originalUrl} not found`,
    code: 'ROUTE_NOT_FOUND'
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      code: err.code,
      details: err.details
    });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({
      path: e.path,
      message: e.message
    }));
    return sendError(res, {
      statusCode: 400,
      message: 'Database validation error',
      code: 'VALIDATION_ERROR',
      details
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return sendError(res, {
      statusCode: 400,
      message: `Invalid identifier format for ${err.path}`,
      code: 'INVALID_ID'
    });
  }

  if (err && err.code === 11000) {
    const fields = err.keyPattern ? Object.keys(err.keyPattern).join(', ') : 'unique field';
    return sendError(res, {
      statusCode: 409,
      message: `A record with that ${fields} already exists`,
      code: 'DUPLICATE_RESOURCE'
    });
  }

  if (err && err.type === 'entity.too.large') {
    return sendError(res, {
      statusCode: 413,
      message: 'Request payload exceeds size limit',
      code: 'PAYLOAD_TOO_LARGE'
    });
  }

  if (err && err.name === 'SyntaxError' && 'body' in err) {
    return sendError(res, {
      statusCode: 400,
      message: 'Malformed JSON request body',
      code: 'MALFORMED_JSON'
    });
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd && process.env.NODE_ENV !== 'test') {
    // eslint-disable-next-line no-console
    console.error('[SignalOps Error]', err);
  }

  return sendError(res, {
    statusCode: 500,
    message: 'An unexpected internal error occurred',
    code: 'INTERNAL_ERROR'
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
