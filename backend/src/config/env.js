const dotenv = require('dotenv');
const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

function parseIntWithDefault(val, fallback) {
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBool(val, fallback = false) {
  if (val === undefined || val === null || val === '') return fallback;
  return String(val).toLowerCase() === 'true';
}

function getEnvConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'test' ? 'test-only-jwt-secret-key-min-32-characters' : '');
  if (!jwtSecret || jwtSecret.length < 32) {
    if (isProd || nodeEnv === 'development') {
      throw new Error('JWT_SECRET environment variable must be set and at least 32 characters long.');
    }
  }

  const corsOriginsRaw = process.env.CORS_ORIGIN || 'http://localhost:5173';
  const corsOrigins = corsOriginsRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    isProd,
    port: parseIntWithDefault(process.env.PORT, 5000),
    mongoUri: process.env.MONGODB_URI || '',
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
    cookieSecure: parseBool(process.env.COOKIE_SECURE, isProd),
    cookieSameSite: process.env.COOKIE_SAME_SITE || (isProd ? 'strict' : 'lax'),
    corsOrigins,
    bootstrapToken: process.env.BOOTSTRAP_TOKEN || '',
    enableEscalationScheduler: parseBool(process.env.ENABLE_ESCALATION_SCHEDULER, nodeEnv !== 'test'),
    escalationCheckIntervalMs: parseIntWithDefault(process.env.ESCALATION_CHECK_INTERVAL_MS, 60000),
    defaultDedupWindowMinutes: parseIntWithDefault(process.env.DEFAULT_DEDUP_WINDOW_MINUTES, 15),
    defaultCorrelationWindowMinutes: parseIntWithDefault(process.env.DEFAULT_CORRELATION_WINDOW_MINUTES, 60),
    defaultAckTimeoutMinutes: parseIntWithDefault(process.env.DEFAULT_ACK_TIMEOUT_MINUTES, 15)
  };
}

module.exports = {
  getEnvConfig
};
