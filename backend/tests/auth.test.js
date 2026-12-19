const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app');
const Organization = require('../src/models/Organization');
const User = require('../src/models/User');
const { ROLES } = require('../src/utils/constants');

describe('Phase 2: Auth, RBAC, CSRF, and Organization Isolation', () => {
  const app = createApp();

  test('Bootstraps first admin only once and enforces bootstrap token', async () => {
    const statusRes1 = await request(app).get('/api/v1/auth/bootstrap-status');
    expect(statusRes1.status).toBe(200);
    expect(statusRes1.body.data.needsBootstrap).toBe(true);

    const badTokenRes = await request(app)
      .post('/api/v1/auth/bootstrap')
      .send({
        organizationName: 'Acme Ops',
        adminName: 'Alice Admin',
        adminEmail: 'alice@acme.io',
        adminPassword: 'StrongPassword!1',
        bootstrapToken: 'wrong-token'
      });
    expect(badTokenRes.status).toBe(403);

    const okRes = await request(app)
      .post('/api/v1/auth/bootstrap')
      .send({
        organizationName: 'Acme Ops',
        adminName: 'Alice Admin',
        adminEmail: 'alice@acme.io',
        adminPassword: 'StrongPassword!1',
        bootstrapToken: process.env.BOOTSTRAP_TOKEN
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.user.role).toBe('ADMIN');

    const secondRes = await request(app)
      .post('/api/v1/auth/bootstrap')
      .send({
        organizationName: 'Second Org',
        adminName: 'Bob Admin',
        adminEmail: 'bob@second.io',
        adminPassword: 'StrongPassword!1',
        bootstrapToken: process.env.BOOTSTRAP_TOKEN
      });
    expect(secondRes.status).toBe(409);
  });

  test('Valid login sets HTTP-only cookie, enforces CSRF on mutations, and revokes token on logout', async () => {
    const org = await Organization.create({ name: 'Org One', slug: 'org-one' });
    const passwordHash = await bcrypt.hash('StrongPassword!1', 8);
    await User.create({
      organizationId: org._id,
      name: 'Admin User',
      email: 'admin@orgone.io',
      passwordHash,
      role: ROLES.ADMIN
    });

    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@orgone.io', password: 'WrongPassword!1' });
    expect(badLogin.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@orgone.io', password: 'StrongPassword!1' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['set-cookie'].some((c) => c.includes('signalops_token=') && c.includes('HttpOnly'))).toBe(true);
    const csrfToken = loginRes.body.data.csrfToken;
    expect(csrfToken).toBeTruthy();

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('admin@orgone.io');

    // Mutation without CSRF header fails
    const noCsrfRes = await agent
      .patch('/api/v1/organizations/current')
      .send({ name: 'Org One Updated' });
    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.code).toBe('CSRF_INVALID');

    // Mutation with CSRF header succeeds
    const withCsrfRes = await agent
      .patch('/api/v1/organizations/current')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Org One Updated' });
    expect(withCsrfRes.status).toBe(200);
    expect(withCsrfRes.body.data.organization.name).toBe('Org One Updated');

    // Logout revokes token
    const logoutRes = await agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await agent.get('/api/v1/auth/me');
    expect(afterLogoutMe.status).toBe(401);
  });

  test('Enforces role authorization and cross-organization isolation', async () => {
    const orgA = await Organization.create({ name: 'Org A', slug: 'org-a' });
    const orgB = await Organization.create({ name: 'Org B', slug: 'org-b' });
    const passwordHash = await bcrypt.hash('StrongPassword!1', 8);

    await User.create({
      organizationId: orgA._id,
      name: 'Org A Engineer',
      email: 'eng@orga.io',
      passwordHash,
      role: ROLES.ENGINEER
    });
    const adminA = await User.create({
      organizationId: orgA._id,
      name: 'Org A Admin',
      email: 'admin@orga.io',
      passwordHash,
      role: ROLES.ADMIN
    });
    const userB = await User.create({
      organizationId: orgB._id,
      name: 'Org B User',
      email: 'user@orgb.io',
      passwordHash,
      role: ROLES.ADMIN
    });

    // Engineer cannot create users or update org settings
    const engAgent = request.agent(app);
    const engLogin = await engAgent
      .post('/api/v1/auth/login')
      .send({ email: 'eng@orga.io', password: 'StrongPassword!1' });
    const engCsrf = engLogin.body.data.csrfToken;

    const createUserForbidden = await engAgent
      .post('/api/v1/users')
      .set('X-CSRF-Token', engCsrf)
      .send({
        name: 'New Eng',
        email: 'new@orga.io',
        password: 'StrongPassword!1',
        role: 'ENGINEER'
      });
    expect(createUserForbidden.status).toBe(403);

    // Admin A cannot access User B
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@orga.io', password: 'StrongPassword!1' });

    const crossOrgUser = await adminAgent.get(`/api/v1/users/${userB._id}`);
    expect(crossOrgUser.status).toBe(404);

    const ownOrgUser = await adminAgent.get(`/api/v1/users/${adminA._id}`);
    expect(ownOrgUser.status).toBe(200);
  });
});
