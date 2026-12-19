function sendSuccess(res, { statusCode = 200, message = 'Operation completed successfully', data = {} } = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data
  });
}

function sendError(res, { statusCode = 500, message = 'Internal server error', code = 'INTERNAL_ERROR', details = undefined } = {}) {
  const payload = {
    success: false,
    message,
    code
  };

  if (details !== undefined) {
    payload.details = details;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  sendSuccess,
  sendError
};
