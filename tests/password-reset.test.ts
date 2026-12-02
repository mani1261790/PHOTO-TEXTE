import { describe, expect, it } from 'vitest';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { passwordOptions, verificationOptions } from '@/lib/auth/password-policy';

function setup(enabled = true) {
  const db: Record<string, any[]> = { user: [], account: [], session: [], verification: [] };
  const messages: { token: string; url: string }[] = [];
  const auth = betterAuth({
    database: memoryAdapter(db),
    baseURL: 'https://auth.example.test',
    secret: 'test-only-password-reset-secret-at-least-32-characters',
    emailAndPassword: passwordOptions(enabled ? async (data) => { messages.push(data); } : undefined),
    verification: verificationOptions,
    advanced: { disableOriginCheck: false, disableCSRFCheck: false },
    rateLimit: { enabled: false }
  });
  const request = async (path: string, body: object) => auth.handler(new Request(`https://auth.example.test/api/auth/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://auth.example.test' },
    body: JSON.stringify(body)
  }));
  const signup = () => request('sign-up/email', { email: 'learner@example.test', password: 'old-password-123', name: 'Learner' });
  const requestReset = (email = 'learner@example.test') => request('request-password-reset', { email, redirectTo: 'https://auth.example.test/reset-password' });
  return { db, messages, request, signup, requestReset };
}

describe('password recovery through Better Auth', () => {
  it('stores hashed tokens, consumes them once, changes the password and revokes sessions', async () => {
    const ctx = setup();
    expect((await ctx.signup()).status).toBe(200);
    expect(ctx.db.session).toHaveLength(1);
    expect((await ctx.requestReset()).status).toBe(200);
    const { token } = ctx.messages[0];
    expect(JSON.stringify(ctx.db.verification)).not.toContain(token);
    const remaining = new Date(ctx.db.verification[0].expiresAt).getTime() - Date.now();
    expect(remaining).toBeGreaterThan(890_000);
    expect(remaining).toBeLessThanOrEqual(900_000);
    expect((await ctx.request('reset-password', { token, newPassword: 'new-password-456' })).status).toBe(200);
    expect(ctx.db.session).toHaveLength(0);
    expect((await ctx.request('reset-password', { token, newPassword: 'attacker-password' })).status).toBe(400);
    expect((await ctx.request('sign-in/email', { email: 'learner@example.test', password: 'old-password-123' })).status).toBe(401);
    expect((await ctx.request('sign-in/email', { email: 'learner@example.test', password: 'new-password-456' })).status).toBe(200);
  });

  it('rejects expired tokens and untrusted callback origins', async () => {
    const ctx = setup();
    await ctx.signup();
    await ctx.requestReset();
    ctx.db.verification[0].expiresAt = new Date(Date.now() - 1000);
    expect((await ctx.request('reset-password', { token: ctx.messages[0].token, newPassword: 'new-password-456' })).status).toBe(400);
    expect((await ctx.request('request-password-reset', { email: 'learner@example.test', redirectTo: 'https://evil.example/reset' })).status).toBe(403);
    expect(ctx.messages).toHaveLength(1);
  });

  it('returns the same response for registered and unknown email addresses', async () => {
    const ctx = setup();
    await ctx.signup();
    const existing = await ctx.requestReset();
    const unknown = await ctx.requestReset('unknown@example.test');
    expect(unknown.status).toBe(existing.status);
    expect(await unknown.json()).toEqual(await existing.json());
    expect(ctx.messages).toHaveLength(1);
  });

  it('fails explicitly when mail delivery has not been configured', async () => {
    const ctx = setup(false);
    const response = await ctx.requestReset();
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'RESET_PASSWORD_DISABLED' });
  });
});
