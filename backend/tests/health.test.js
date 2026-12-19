const request = require('supertest');
const mongoose = require('mongoose');
const { createApp } = require('../src/app');

describe('Health Check Endpoints', () => {
  const app = createApp();

  test('GET /api/health returns 200 and connected database state when Mongoose is connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: 'SignalOps API is healthy',
      database: 'connected'
    });
  });

  test('GET /api/health reflects actual Mongoose disconnected state', async () => {
    await mongoose.disconnect();

    try {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        success: false,
        message: 'SignalOps API database is not connected',
        database: 'disconnected'
      });
    } finally {
      await mongoose.connect(process.env.MONGODB_URI, { autoIndex: true });
    }
  });

  test('Existing GET /api/v1/health endpoint remains intact', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('connected');
  });
});
