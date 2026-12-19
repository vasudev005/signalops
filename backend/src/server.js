const http = require('http');
const { getEnvConfig } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');
const {
  startEscalationScheduler,
  stopEscalationScheduler
} = require('./jobs/escalationScheduler');

let server = null;

async function startServer() {
  const config = getEnvConfig();

  if (!config.mongoUri) {
    throw new Error('MONGODB_URI is required to start SignalOps backend.');
  }

  await connectDB(config.mongoUri);
  // eslint-disable-next-line no-console
  console.log('[SignalOps] Connected to MongoDB');

  const app = createApp();
  server = http.createServer(app);

  server.listen(config.port, () => {
    // eslint-disable-next-line no-console
    console.log(`[SignalOps] API server listening on port ${config.port} (${config.nodeEnv})`);
    startEscalationScheduler();
  });

  const shutdown = async (signal) => {
    // eslint-disable-next-line no-console
    console.log(`[SignalOps] Received ${signal}. Starting graceful shutdown...`);
    stopEscalationScheduler();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    // eslint-disable-next-line no-console
    console.log('[SignalOps] Shutdown complete.');
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
  startServer().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[SignalOps] Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { startServer };
