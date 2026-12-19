const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Organization = require('../models/Organization');
const User = require('../models/User');
const RevokedToken = require('../models/RevokedToken');
const { getEnvConfig } = require('../config/env');
const { recordAudit } = require('./auditService');
const { ROLES, USER_STATUS } = require('../utils/constants');
const {
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  ValidationError
} = require('../utils/errors');
const { generateRandomToken, timingSafeEqualString } = require('../utils/crypto');

function getBcryptRounds() {
  return process.env.NODE_ENV === 'test' ? 8 : 12;
}

function slugifyName(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'default-org';
}

async function getBootstrapStatus() {
  const adminCount = await User.countDocuments({ role: ROLES.ADMIN });
  return { needsBootstrap: adminCount === 0 };
}

async function bootstrapFirstAdmin({
  organizationName,
  organizationSlug,
  adminName,
  adminEmail,
  adminPassword,
  providedBootstrapToken
}) {
  const config = getEnvConfig();
  if (!config.bootstrapToken || config.bootstrapToken.length < 16) {
    throw new ForbiddenError(
      'Bootstrap initialization is disabled because BOOTSTRAP_TOKEN is not configured',
      'BOOTSTRAP_DISABLED'
    );
  }

  if (!providedBootstrapToken || !timingSafeEqualString(providedBootstrapToken, config.bootstrapToken)) {
    throw new ForbiddenError('Invalid bootstrap token', 'INVALID_BOOTSTRAP_TOKEN');
  }

  const existingAdminCount = await User.countDocuments({ role: ROLES.ADMIN });
  if (existingAdminCount > 0) {
    throw new ConflictError(
      'System is already initialized with an administrator',
      'ALREADY_INITIALIZED'
    );
  }

  const slug = organizationSlug || slugifyName(organizationName);
  const existingOrg = await Organization.findOne({ slug });
  if (existingOrg) {
    throw new ConflictError('Organization already exists', 'ORG_EXISTS');
  }

  const organization = await Organization.create({
    name: organizationName,
    slug,
    settings: {
      deduplicationWindowMinutes: config.defaultDedupWindowMinutes,
      correlationWindowMinutes: config.defaultCorrelationWindowMinutes,
      defaultAckTimeoutMinutes: config.defaultAckTimeoutMinutes
    }
  });

  const passwordHash = await bcrypt.hash(adminPassword, getBcryptRounds());
  const user = await User.create({
    organizationId: organization._id,
    name: adminName,
    email: adminEmail,
    passwordHash,
    role: ROLES.ADMIN,
    status: USER_STATUS.ACTIVE,
    jobTitle: 'Platform Administrator'
  });

  await recordAudit({
    organizationId: organization._id,
    actorId: user._id,
    actorType: 'USER',
    actorName: user.name,
    action: 'ADMIN_BOOTSTRAPPED',
    resourceType: 'AUTH',
    resourceId: user._id.toString(),
    description: `Initialized organization "${organization.name}" and first administrator ${user.email}`,
    metadata: { email: user.email, organizationSlug: organization.slug }
  });

  return {
    organization,
    user: user.toSafeObject()
  };
}

function issueAuthTokens(user) {
  const config = getEnvConfig();
  const jti = generateRandomToken(16);
  const csrfToken = generateRandomToken(24);

  const token = jwt.sign(
    {
      sub: user._id.toString(),
      organizationId: user.organizationId.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
      jti
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  return { token, csrfToken, jti };
}

async function login({ email, password, ipAddress }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (user.status !== USER_STATUS.ACTIVE) {
    await recordAudit({
      organizationId: user.organizationId,
      actorId: user._id,
      actorType: 'USER',
      actorName: user.name,
      action: 'LOGIN_BLOCKED_INACTIVE',
      resourceType: 'AUTH',
      resourceId: user._id.toString(),
      description: `Blocked login attempt for inactive account ${user.email}`,
      metadata: { ipAddress }
    });
    throw new UnauthorizedError('Account is deactivated. Contact your administrator.', 'ACCOUNT_INACTIVE');
  }

  const organization = await Organization.findById(user.organizationId);
  if (!organization || organization.status !== 'ACTIVE') {
    throw new ForbiddenError('Organization is suspended or unavailable', 'ORG_UNAVAILABLE');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    await recordAudit({
      organizationId: user.organizationId,
      actorId: user._id,
      actorType: 'USER',
      actorName: user.name,
      action: 'LOGIN_FAILED',
      resourceType: 'AUTH',
      resourceId: user._id.toString(),
      description: `Failed login attempt for ${user.email}`,
      metadata: { ipAddress }
    });
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const { token, csrfToken } = issueAuthTokens(user);

  await recordAudit({
    organizationId: user.organizationId,
    actorId: user._id,
    actorType: 'USER',
    actorName: user.name,
    action: 'LOGIN_SUCCESS',
    resourceType: 'AUTH',
    resourceId: user._id.toString(),
    description: `User ${user.email} signed in`,
    metadata: { role: user.role, ipAddress }
  });

  return {
    token,
    csrfToken,
    user: user.toSafeObject(),
    organization
  };
}

async function logout({ user, organizationId, authContext }) {
  if (authContext && authContext.jti) {
    const expiresAt = authContext.exp
      ? new Date(authContext.exp * 1000)
      : new Date(Date.now() + 8 * 60 * 60 * 1000);

    await RevokedToken.updateOne(
      { jti: authContext.jti },
      {
        $setOnInsert: {
          jti: authContext.jti,
          userId: user._id,
          organizationId,
          expiresAt
        }
      },
      { upsert: true }
    );
  }

  await recordAudit({
    organizationId,
    actorId: user._id,
    actorType: 'USER',
    actorName: user.name,
    action: 'LOGOUT',
    resourceType: 'AUTH',
    resourceId: user._id.toString(),
    description: `User ${user.email} signed out`
  });
}

async function changePassword({ userId, organizationId, currentPassword, newPassword }) {
  const user = await User.findOne({ _id: userId, organizationId }).select('+passwordHash');
  if (!user) {
    throw new UnauthorizedError('User not found', 'UNAUTHORIZED');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ValidationError('Current password is incorrect');
  }

  if (currentPassword === newPassword) {
    throw new ValidationError('New password must differ from the current password');
  }

  user.passwordHash = await bcrypt.hash(newPassword, getBcryptRounds());
  user.tokenVersion += 1;
  await user.save();

  await recordAudit({
    organizationId,
    actorId: user._id,
    actorType: 'USER',
    actorName: user.name,
    action: 'PASSWORD_CHANGED',
    resourceType: 'AUTH',
    resourceId: user._id.toString(),
    description: `User ${user.email} updated their password`
  });

  const { token, csrfToken } = issueAuthTokens(user);
  return { token, csrfToken, user: user.toSafeObject() };
}

module.exports = {
  getBootstrapStatus,
  bootstrapFirstAdmin,
  login,
  logout,
  changePassword
};
