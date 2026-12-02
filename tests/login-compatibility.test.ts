import { scryptSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { records } = vi.hoisted(() => ({ records: { user: [], account: [], session: [], verification: [] } as Record<string, any[]> }));
vi.mock('better-auth', async (importOriginal) => {
  const original = await importOriginal<typeof import('better-auth')>();
  const { memoryAdapter } = await import('better-auth/adapters/memory');
  return { ...original, betterAuth: (options: Parameters<typeof original.betterAuth>[0]) => original.betterAuth({
    ...options, database: memoryAdapter(records), rateLimit: { enabled: false }
  }) };
});
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: async () => ({
  env: { BETTER_AUTH_URL: 'https://auth.example.test', BETTER_AUTH_SECRET: 'test-only-at-least-32-characters-secret' },
  ctx: { waitUntil: vi.fn() }
}) }));
// Rate-limit behavior has its own SQLite-backed tests. Keep the real login route and auth configuration.
vi.mock('@/lib/auth/rate-limit', () => ({ guardAuthRequest: async () => null }));
import { POST } from '@/app/api/auth/login/route';

const password = 'compatibility-test-password';
const salt = '0123456789abcdef0123456789abcdef';
// Independent derivation represents a password persisted by the October release.
const persistedHash = `scrypt$v1$16384$8$5$${salt}$${scryptSync(password, salt, 64, { N: 16384, r: 8, p: 5, maxmem: 32 * 1024 * 1024 }).toString('hex')}`;
const request = (value: string) => new NextRequest('https://auth.example.test/api/auth/login', {
  method: 'POST', headers: { origin: 'https://auth.example.test', 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'compatibility@example.test', password: value })
});
beforeEach(() => {
  for (const key of Object.keys(records)) records[key] = [];
  const now = new Date();
  records.user.push({ id: 'compatibility-user', name: 'Compatibility', email: 'compatibility@example.test', emailVerified: false, createdAt: now, updatedAt: now });
  records.account.push({ id: 'compatibility-account', accountId: 'compatibility-user', userId: 'compatibility-user', providerId: 'credential', password: persistedHash, createdAt: now, updatedAt: now });
});
describe('deployed login contract', () => {
  it('logs in with an already-persisted versioned hash through the real auth configuration', async () => {
    const response = await POST(request(password));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user_id: 'compatibility-user', authenticated: true });
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
  });
  it('rejects a wrong password without converting it to an internal error', async () => {
    const response = await POST(request('incorrect-password'));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'LOGIN_FAILED' } });
    expect(records.session).toHaveLength(0);
  });
});
