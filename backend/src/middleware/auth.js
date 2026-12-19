const jwt = require('jsonwebtoken');
const { getEnvConfig } = require('../config/env');
const User = require('../models/User');
const Organization = require('../models/Organization');
const RevokedToken = require('../models/RevokedToken');
const { UnauthorizedError, ForbiddenError } = require('../utils/errors');
const { timingSafeEqualString } = require('../utils/crypto');
const { USER_STATUS } = require('../utils/constants');

const AUTH_COOKIE_NAME = 'signalops_token';
const CSRF_COOKIE_NAME = 'signalops_csrf';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractToken(req) {
  if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
    return { token: req.cookies[AUTH_COOKIE_NAME], viaCookie: true };
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  return { token: null, viaCookie: false };
}

async function authenticate(req, _res, next) {
  try {
    const config = getEnvConfig();
    const { token, viaCookie } = extractToken(req);

    if (!token) {
      return next(new UnauthorizedError('Authentication required', 'AUTH_REQUIRED'));
    }

    if (viaCookie && STATE_CHANGING_METHODS.has(req.method)) {
      const csrfCookie = req.cookies[CSRF_COOKIE_NAME];
      const csrfHeader = req.headers['x-csrf-token'];
      if (!csrfCookie || !csrfHeader || !timingSafeEqualString(csrfCookie, String(csrfHeader))) {
        return next(new ForbiddenError('Invalid or missing CSRF token', 'CSRF_INVALID'));
      }
    }

    let decoded;
    try {
      decoded = jwt.verify(token, config.jwtSecret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(new UnauthorizedError('Session has expired, please sign in again', 'TOKEN_EXPIRED'));
      }
      return next(new UnauthorizedError('Invalid authentication token', 'TOKEN_INVALID'));
    }

    if (!decoded || !decoded.sub || !decoded.jti || !decoded.organizationId) {
      return next(new UnauthorizedError('Invalid authentication payload', 'TOKEN_INVALID'));
    }

    const revoked = await RevokedToken.exists({ jti: decoded.jti });
    if (revoked) {
      return next(new UnauthorizedError('Session has been revoked', 'TOKEN_REVOKED'));
    }

    const user = await User.findById(decoded.sub);
    if (!user || user.status !== USER_STATUS.ACTIVE) {
      return next(new UnauthorizedError('Account is inactive or no longer exists', 'ACCOUNT_INACTIVE'));
    }

    if (user.tokenVersion !== decoded.tokenVersion) {
      return next(new UnauthorizedError('Session is no longer valid', 'SESSION_INVALIDATED'));
    }

    if (user.organizationId.toString() !== decoded.organizationId) {
      return next(new ForbiddenError('Organization mismatch', 'ORG_MISMATCH'));
    }

    const organization = await Organization.findById(user.organizationId);
    if (!organization || organization.status !== 'ACTIVE') {
      return next(new ForbiddenError('Organization is suspended or unavailable', 'ORG_UNAVAILABLE'));
    }

    req.user = user;
    req.organization = organization;
    req.organizationId = organization._id;
    req.authContext = {
      jti: decoded.jti,
      exp: decoded.exp
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required', 'AUTH_REQUIRED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Role ${req.user.role} is not authorized to perform this operation`,
          'INSUFFICIENT_ROLE'
        )
      );
    }
    return next();
  };
}

module.exports = {
  AUTH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  authenticate,
  authorize
};
