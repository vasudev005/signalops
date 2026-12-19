const express = require('express');
const mongoose = require('mongoose');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

router.get('/', (_req, res) => {
  const dbStateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  const readyState = mongoose.connection.readyState;

  return sendSuccess(res, {
    statusCode: readyState === 1 ? 200 : 503,
    message: readyState === 1 ? 'Service healthy' : 'Database not connected',
    data: {
      status: readyState === 1 ? 'UP' : 'DEGRADED',
      database: dbStateMap[readyState] || 'unknown',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    }
  });
});

module.exports = router;
