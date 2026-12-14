import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { ConfigError, loadConfig } from '../src/config/index.js';
import { app, authAs, config, setupTestDatabase, teardownTestDatabase, USERS } from './helpers.js';

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);

const login = (body: object, ip = '203.0.113.1') => request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send(body);

const signed = (claims: object, options: jwt.SignOptions = {}, secret = config.jwt.secret) =>
  jwt.sign(claims, secret, { issuer: 'production-order-dashboard', audience: 'production-order-dashboard-api', expiresIn: 60, ...options });

describe('POST /api/v1/auth/login', () => {
  it('returns a signed access token and the public user, never the password hash', async () => {
    const res = await login(USERS.manager);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, message: expect.any(String) });
    expect(res.body.data.user).toEqual({ id: expect.any(Number), email: 'manager@plant.test', name: 'Rina Okafor', role: 'manager' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|\$2[aby]\$/i);

    const claims = jwt.verify(res.body.data.accessToken, config.jwt.secret) as jwt.JwtPayload;
    expect(claims).toMatchObject({ role: 'manager', name: 'Rina Okafor' });
    expect(claims.exp! - claims.iat!).toBe(config.jwt.expiresInSeconds);
  });

  it('gives the same 401 for a wrong password and an unknown email, so accounts cannot be enumerated', async () => {
    const wrongPassword = await login({ ...USERS.manager, password: 'nope' });
    const unknownEmail = await login({ email: 'ghost@plant.test', password: 'nope' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('treats the email case-insensitively', async () => {
    const res = await login({ ...USERS.manager, email: 'Manager@Plant.TEST' });
    expect(res.status).toBe(200);
  });

  it('rejects a malformed body with 400 and field details', async () => {
    const res = await login({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, errorCode: 'VALIDATION_ERROR' });
    expect(Object.keys(res.body.errorDetails)).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('rate-limits repeated attempts from one address with 429', async () => {
    const previous = config.auth.loginRateLimit;
    config.auth.loginRateLimit = 2;
    try {
      const attempt = () => login({ ...USERS.manager, password: 'nope' }, '198.51.100.7');
      expect((await attempt()).status).toBe(401);
      expect((await attempt()).status).toBe(401);
      const third = await attempt();
      expect(third.status).toBe(429);
      expect(third.body.errorCode).toBe('TOO_MANY_REQUESTS');
      // Another address is unaffected.
      expect((await login(USERS.manager, '198.51.100.8')).status).toBe(200);
    } finally {
      config.auth.loginRateLimit = previous;
    }
  });
});

describe('protected routes', () => {
  it('requires a bearer token', async () => {
    const res = await request(app).get('/api/v1/orders');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, errorCode: 'UNAUTHORIZED' });
  });

  it.each([
    ['a garbage token', 'not-a-jwt'],
    ['a token signed with another secret', signed({ sub: '1', name: 'X', role: 'manager' }, {}, 'some-other-secret-of-sufficient-length-123')],
    ['an expired token', signed({ sub: '1', name: 'X', role: 'manager' }, { expiresIn: -10 })],
    ['a token for another audience', signed({ sub: '1', name: 'X', role: 'manager' }, { audience: 'someone-else' })],
    ['an unsigned "alg: none" token', jwt.sign({ sub: '1', name: 'X', role: 'manager' }, '', { algorithm: 'none' })],
    ['a token with an unknown role', signed({ sub: '1', name: 'X', role: 'admin' })],
  ])('rejects %s', async (_label, token) => {
    const res = await request(app).get('/api/v1/orders').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('explains when the session has expired', async () => {
    const res = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${signed({ sub: '1', name: 'X', role: 'manager' }, { expiresIn: -10 })}`);
    expect(res.body.message).toMatch(/expired/);
  });

  it('GET /api/v1/auth/me returns the signed-in user', async () => {
    const res = await request(app).get('/api/v1/auth/me').set(await authAs('viewer'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ email: 'viewer@plant.test', role: 'viewer' });
  });
});

describe('loadConfig', () => {
  it('refuses to start in production without a strong JWT secret', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(ConfigError);
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'short' })).toThrow(/at least 32/);
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32) })).not.toThrow();
  });

  it('rejects an invalid plant time zone', () => {
    expect(() => loadConfig({ PLANT_TIME_ZONE: 'Mars/Olympus' })).toThrow(/time zone/);
  });

  it('reads a database CA certificate, including one pasted with literal \\n line breaks', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';
    expect(loadConfig({ DATABASE_CA: pem.replace(/\n/g, '\\n') }).database.ca).toBe(pem);
    expect(loadConfig({ DATABASE_CA: `${pem}\n` }).database.ca).toBe(pem);
    expect(loadConfig({ DATABASE_CA: '  ' }).database.ca).toBeUndefined();
    expect(loadConfig({}).database.ca).toBeUndefined();
  });
});
