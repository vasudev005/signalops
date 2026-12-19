const rateLimit = require('express-rate-limit');
const { sendError } = require('../utils/response');

function createLimiter({ windowMs, max, message, code = 'RATE_LIMIT_EXCEEDED' }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    handler: (_req, res) =>
      sendError(res, {
        statusCode: 429,
        message,
        code
      })
  });
}

const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please try again later.'
});

const ingestLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Alert ingestion rate limit exceeded.'
});

const sensitiveLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many sensitive requests. Please try again later.'
});

module.exports = {
  loginLimiter,
  ingestLimiter,
  sensitiveLimiter
};
