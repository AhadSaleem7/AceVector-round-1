import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetEnvCacheForTest } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { hashPassword } from '../src/services/auth/authService.js';

describe('Auth & RBAC integration tests (F1 + F13 skeleton)', () => {
  let mongod: MongoMemoryServer;
  const prevEnv = { ...process.env };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.JWT_SECRET = 'integration-test-secret-key-12345';
    process.env.JWT_EXPIRES_IN = '1h';
    resetEnvCacheForTest();
    await mongoose.connect(mongod.getUri());
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
    process.env = { ...prevEnv };
    resetEnvCacheForTest();
  });

  it('supports register -> login -> /api/auth/me end to end', async () => {
    const app = createApp();

    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Asha Learner',
        email: 'asha@example.com',
        password: 'Password123!',
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTypeOf('string');
    expect(regRes.body.user.email).toBe('asha@example.com');
    expect(regRes.body.user.role).toBe('learner');
    expect(regRes.body.user.passwordHash).toBeUndefined();

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'asha@example.com',
        password: 'Password123!',
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTypeOf('string');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('asha@example.com');
    expect(meRes.body.user.role).toBe('learner');
  });

  it('ignores role: "admin" in self-registration body and creates a learner', async () => {
    const app = createApp();

    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Privilege Escalation Attempt',
        email: 'sneaky@example.com',
        password: 'Password123!',
        role: 'admin',
      });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('learner');

    const saved = await User.findOne({ email: 'sneaky@example.com' }).lean();
    expect(saved?.role).toBe('learner');
  });

  it('rejects duplicate email registration with 409', async () => {
    const app = createApp();

    await request(app).post('/api/auth/register').send({
      name: 'First',
      email: 'dup@example.com',
      password: 'Password123!',
    });

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Second',
      email: 'DUP@example.com',
      password: 'Password123!',
    });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('enforces 401 without token, 403 for learner on admin routes, and 200 for admin', async () => {
    const app = createApp();

    const noTokenRes = await request(app).get('/api/admin/learners');
    expect(noTokenRes.status).toBe(401);

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Learner User',
      email: 'learner@example.com',
      password: 'Password123!',
    });
    const learnerToken = regRes.body.token as string;

    const learnerAdminRes = await request(app)
      .get('/api/admin/learners')
      .set('Authorization', `Bearer ${learnerToken}`);
    expect(learnerAdminRes.status).toBe(403);
    expect(learnerAdminRes.body.error.code).toBe('FORBIDDEN');

    await User.create({
      name: 'Admin User',
      email: 'admin@example.com',
      passwordHash: await hashPassword('AdminPass123!'),
      role: 'admin',
    });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPass123!',
    });

    const adminRes = await request(app)
      .get('/api/admin/learners')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);

    expect(adminRes.status).toBe(200);
    expect(adminRes.body.learners).toHaveLength(1);
    expect(adminRes.body.learners[0].email).toBe('learner@example.com');
  });

  it('serves /healthz and returns JSON 404 for unknown /api routes', async () => {
    const app = createApp();

    const healthRes = await request(app).get('/healthz');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toEqual({
      ok: true,
      db: 'up',
      embedderReady: false,
    });

    const unknownRes = await request(app).get('/api/unknown-route');
    expect(unknownRes.status).toBe(404);
    expect(unknownRes.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'API route not found',
      },
    });
  });
});
