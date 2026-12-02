import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { getAppEnv } = vi.hoisted(() => ({ getAppEnv: vi.fn() }));
vi.mock('@/lib/cloudflare/context', () => ({ getAppEnv, getRuntimeSecret: () => 'test-secret' }));
import { consumeLimit, guardAuthRequest } from '@/lib/auth/rate-limit';

describe('shared authentication limits', () => {
  let sqlite: DatabaseSync;
  let db: D1Database;
  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readFileSync('cloudflare/migrations/0005_auth_rate_limits.sql', 'utf8'));
    db = { prepare: (sql: string) => ({ bind: (...args: (string | number)[]) => ({
      first: async () => sqlite.prepare(sql).get(...args),
      run: async () => sqlite.prepare(sql).run(...args)
    }) }) } as unknown as D1Database;
    getAppEnv.mockResolvedValue({ DB: db, BETTER_AUTH_URL: 'https://auth.example.test' });
  });
  afterEach(() => sqlite.close());
  function request(path: string, email: string, ip = '192.0.2.1', origin = 'https://auth.example.test') {
    return new Request(`https://auth.example.test/api/auth${path}`, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify({ email }) });
  }
  it('caps concurrent requests atomically and resets after expiry', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => consumeLimit(db, 'same', 3, 60, 1000)));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await consumeLimit(db, 'same', 3, 60, 61_000)).toBe(true);
  });
  it('shares email limits across IPs, normalizes addresses and stores no raw identities', async () => {
    for (let i = 0; i < 3; i++) expect(await guardAuthRequest(request('/request-password-reset', 'Learner@example.test', `192.0.2.${i}`))).toBeNull();
    const denied = await guardAuthRequest(request('/request-password-reset', 'learner@example.test', '192.0.2.99'));
    expect(denied?.status).toBe(429);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM auth_rate_limits').all())).not.toMatch(/example|192\.0\.2/);
  });
  it('shares login limits between the custom and standard endpoints', async () => {
    for (let i = 0; i < 10; i++) expect(await guardAuthRequest(request(i % 2 ? '/login' : '/sign-in/email', 'learner@example.test'))).toBeNull();
    expect((await guardAuthRequest(request('/sign-in/email', 'learner@example.test')))?.status).toBe(429);
  });
  it('rejects foreign origins and fails closed on storage failure', async () => {
    expect((await guardAuthRequest(request('/login', 'test@example.test', '192.0.2.1', 'https://evil.example')))?.status).toBe(403);
    sqlite.exec('DROP TABLE auth_rate_limits');
    expect((await guardAuthRequest(request('/login', 'test@example.test')))?.status).toBe(503);
  });
});
