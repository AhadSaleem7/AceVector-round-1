import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetEnvCacheForTest } from '../src/config/env.js';
import {
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from '../src/services/auth/authService.js';

describe('Auth unit tests (F1)', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
    process.env.JWT_SECRET = 'test-secret-at-least-16-chars';
    process.env.JWT_EXPIRES_IN = '1h';
    resetEnvCacheForTest();
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    resetEnvCacheForTest();
  });

  it('hashes passwords so stored hash differs from plaintext and verifies with bcrypt', async () => {
    const plain = 'SuperSecret123!';
    const hash = await hashPassword(plain);

    expect(hash).not.toBe(plain);
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword(plain, hash)).toBe(true);
    expect(await verifyPassword('WrongPass123!', hash)).toBe(false);
  });

  it('signs and verifies JWT and rejects tampered tokens', () => {
    const token = signAuthToken('user-123', 'learner');
    const payload = verifyAuthToken(token);
    expect(payload).toEqual({ sub: 'user-123', role: 'learner' });

    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.tamperedsignature`;
    expect(() => verifyAuthToken(tampered)).toThrow();
  });
});
