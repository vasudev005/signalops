const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const { getEnvConfig } = require('./config/env');
const apiV1Routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { ForbiddenError } = require('./utils/errors');

function createApp() {
  const config = getEnvConfig();
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new ForbiddenError(`Origin ${origin} is not allowed by CORS`, 'CORS_FORBIDDEN'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Service-Key', 'X-Bootstrap-Token']
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));
  app.use(cookieParser());

  if (config.nodeEnv !== 'test') {
    app.use(morgan(config.isProd ? 'combined' : 'dev'));
  }

  app.get('/api/health', (_req, res) => {
    const dbStateMap = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting'
    };
    const readyState = mongoose.connection.readyState;
    const isConnected = readyState === 1;

    return res.status(isConnected ? 200 : 503).json({
      success: isConnected,
      message: isConnected ? 'SignalOps API is healthy' : 'SignalOps API database is not connected',
      database: dbStateMap[readyState] || 'unknown'
    });
  });

  app.use('/api/v1', apiV1Routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
