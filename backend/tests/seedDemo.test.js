const request = require('supertest');
const { createApp } = require('../src/app');
const { seedDemo } = require('../src/scripts/seedDemo');
const User = require('../src/models/User');
const Service = require('../src/models/Service');
const Alert = require('../src/models/Alert');
const AlertEvent = require('../src/models/AlertEvent');
const Incident = require('../src/models/Incident');
const EscalationPolicy = require('../src/models/EscalationPolicy');

describe('Demo data seed', () => {
  test('seeds role accounts and usable operational data idempotently', async () => {
    const app = createApp();
    const password = 'DemoPassword!1';

    await seedDemo({ password });
    await seedDemo({ password });

    expect(await User.countDocuments()).toBe(7);
    expect(await Service.countDocuments()).toBe(4);
    expect(await Alert.countDocuments()).toBe(4);
    expect(await AlertEvent.countDocuments()).toBe(4);
    expect(await Incident.countDocuments({ status: 'OPEN' })).toBe(1);
    expect(await Incident.countDocuments({ status: 'ACKNOWLEDGED' })).toBe(1);
    expect(await Incident.countDocuments({ status: 'IN_PROGRESS' })).toBe(1);
    expect(await Incident.countDocuments({ status: 'RESOLVED' })).toBe(1);
    expect(await EscalationPolicy.countDocuments()).toBe(1);
    expect(
      await User.countDocuments({
        name: { $in: ['Aanya Sharma', 'Rohan Mehta', 'Kavya Iyer', 'Aarav Joshi', 'Ananya Desai', 'Ishaan Kapoor', 'Meera Iyer'] }
      })
    ).toBe(7);

    const demoLogins = await Promise.all(
      [
        ['aanya.sharma@signalops.local', 'ADMIN'],
        ['rohan.mehta@signalops.local', 'MANAGER'],
        ['aarav.joshi@signalops.local', 'ENGINEER']
      ].map(async ([email, role]) => {
        const agent = request.agent(app);
        const login = await agent.post('/api/v1/auth/login').send({ email, password });
        return { agent, role, login };
      })
    );
    demoLogins.forEach(({ role, login }) => {
      expect(login.status).toBe(200);
      expect(login.body.data.user.role).toBe(role);
    });

    const dashboard = await demoLogins[0].agent.get('/api/v1/dashboard/stats');
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.summary).toEqual(
      expect.objectContaining({
        totalAlerts: 4,
        activeAlerts: 3,
        totalIncidents: 4,
        openIncidents: 3,
        unacknowledgedIncidents: 1,
        resolvedIncidents: 1
      })
    );
    expect(dashboard.body.data.serviceHealth).toHaveLength(4);
  });
});
