const bcrypt = require('bcryptjs');
const { getEnvConfig } = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const Organization = require('../models/Organization');
const User = require('../models/User');
const { recordAudit } = require('../services/auditService');
const { ROLES, USER_STATUS } = require('../utils/constants');
const { generateRandomToken } = require('../utils/crypto');

async function run() {
  const config = getEnvConfig();
  if (!config.mongoUri) {
    throw new Error('MONGODB_URI must be configured in .env before running init-admin.');
  }

  const orgName = process.env.INIT_ORG_NAME || 'SignalOps Operations';
  const orgSlug = process.env.INIT_ORG_SLUG || 'signalops-ops';
  const adminName = process.env.INIT_ADMIN_NAME || 'Primary Administrator';
  const adminEmail = (process.env.INIT_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.INIT_ADMIN_PASSWORD || `${generateRandomToken(8)}!Aa1`;

  if (!adminEmail) {
    throw new Error('INIT_ADMIN_EMAIL environment variable is required.');
  }

  await connectDB(config.mongoUri);

  const existingAdmin = await User.findOne({ role: ROLES.ADMIN });
  if (existingAdmin) {
    // eslint-disable-next-line no-console
    console.log(`[init-admin] System already initialized (admin: ${existingAdmin.email}). Skipping.`);
    await disconnectDB();
    return;
  }

  const organization = await Organization.create({
    name: orgName,
    slug: orgSlug,
    settings: {
      deduplicationWindowMinutes: config.defaultDedupWindowMinutes,
      correlationWindowMinutes: config.defaultCorrelationWindowMinutes,
      defaultAckTimeoutMinutes: config.defaultAckTimeoutMinutes
    }
  });

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  const admin = await User.create({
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
    actorId: admin._id,
    actorType: 'SYSTEM',
    actorName: 'CLI Init Script',
    action: 'ADMIN_BOOTSTRAPPED',
    resourceType: 'AUTH',
    resourceId: admin._id.toString(),
    description: `Initialized organization "${organization.name}" and admin ${admin.email}`
  });

  // eslint-disable-next-line no-console
  console.log(`[init-admin] Created organization "${organization.name}" (${organization.slug})`);
  // eslint-disable-next-line no-console
  console.log(`[init-admin] Created ADMIN user: ${admin.email}`);
  if (!process.env.INIT_ADMIN_PASSWORD) {
    // eslint-disable-next-line no-console
    console.log(`[init-admin] Generated one-time password: ${adminPassword}`);
  }

  await disconnectDB();
}

run().catch(async (err) => {
  // eslint-disable-next-line no-console
  console.error('[init-admin] Failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
