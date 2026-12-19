const authService = require('../services/authService');
const { getEnvConfig } = require('../config/env');
const { sendSuccess } = require('../utils/response');
const { AUTH_COOKIE_NAME, CSRF_COOKIE_NAME } = require('../middleware/auth');

function setAuthCookies(res, token, csrfToken) {
  const config = getEnvConfig();
  const maxAge = 8 * 60 * 60 * 1000;

  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge
  });
}

function clearAuthCookies(res) {
  const config = getEnvConfig();
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/'
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/'
  });
}

async function getBootstrapStatus(_req, res, next) {
  try {
    const status = await authService.getBootstrapStatus();
    return sendSuccess(res, {
      message: 'Bootstrap status retrieved',
      data: status
    });
  } catch (err) {
    return next(err);
  }
}

async function bootstrap(req, res, next) {
  try {
    const providedBootstrapToken = req.headers['x-bootstrap-token'] || req.body.bootstrapToken;
    const result = await authService.bootstrapFirstAdmin({
      ...req.body,
      providedBootstrapToken
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'First organization and administrator initialized successfully',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { token, csrfToken, user, organization } = await authService.login({
      email: req.body.email,
      password: req.body.password,
      ipAddress: req.ip
    });

    setAuthCookies(res, token, csrfToken);

    return sendSuccess(res, {
      message: 'Signed in successfully',
      data: {
        user,
        organization,
        csrfToken
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    await authService.logout({
      user: req.user,
      organizationId: req.organizationId,
      authContext: req.authContext
    });

    clearAuthCookies(res);

    return sendSuccess(res, {
      message: 'Signed out successfully',
      data: {}
    });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const csrfToken = req.cookies ? req.cookies[CSRF_COOKIE_NAME] : undefined;
    return sendSuccess(res, {
      message: 'Current session retrieved',
      data: {
        user: req.user.toSafeObject(),
        organization: req.organization,
        csrfToken
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { token, csrfToken, user } = await authService.changePassword({
      userId: req.user._id,
      organizationId: req.organizationId,
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword
    });

    setAuthCookies(res, token, csrfToken);

    return sendSuccess(res, {
      message: 'Password updated successfully',
      data: { user, csrfToken }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getBootstrapStatus,
  bootstrap,
  login,
  logout,
  me,
  changePassword
};
