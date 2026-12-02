import { afterEach, describe, expect, it, vi } from 'vitest';
import { createResetEmailSender } from '@/lib/auth/reset-email';
import type { AppEnv } from '@/lib/cloudflare/context';

describe('reset email delivery', () => {
  afterEach(() => vi.unstubAllGlobals());
  const input = { user: { email: 'learner@example.test' }, url: 'https://photo.example.test/api/auth/reset-password/test-token' };
  const resendEnv = { RESEND_API_KEY: 'test-only-key', AUTH_EMAIL_FROM: 'no-reply@example.test', BETTER_AUTH_URL: 'https://photo.example.test' } as AppEnv;
  it('sends through the fixed Resend HTTPS endpoint without leaking tokens into the endpoint', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ id: 'accepted-id' }));
    vi.stubGlobal('fetch', request);
    await createResetEmailSender(resendEnv)!(input);
    const [endpoint, options] = request.mock.calls[0];
    expect(endpoint).toBe('https://api.resend.com/emails');
    expect(options.redirect).toBe('error');
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.headers.Authorization).toBe('Bearer test-only-key');
    const body = JSON.parse(options.body);
    expect(body.from).toBe('PHOTO-TEXTE <no-reply@example.test>');
    expect(body.to).toEqual(['learner@example.test']);
    expect(body.text).toContain('/reset-password#token=test-token');
    expect(body).not.toHaveProperty('scheduled_at');
  });
  it.each([401, 429, 500])('rejects provider HTTP %s without exposing the provider body', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private-provider-data', { status })));
    await expect(createResetEmailSender(resendEnv)!(input)).rejects.toThrow(`Reset email delivery failed (HTTP ${status})`);
  });
  it('rejects missing acceptance and network failures', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', request);
    await expect(createResetEmailSender(resendEnv)!(input)).rejects.toThrow('acknowledgement missing');
    request.mockRejectedValue(new Error('network failed'));
    await expect(createResetEmailSender(resendEnv)!(input)).rejects.toThrow();
  });
  it('rejects foreign URLs before contacting Resend', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    await expect(createResetEmailSender(resendEnv)!({ ...input, url: 'https://evil.example/api/auth/reset-password/test-token' })).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  function setup() {
    const send = vi.fn().mockResolvedValue({ messageId: 'test' });
    const env = { AUTH_EMAIL: { send }, AUTH_EMAIL_FROM: 'no-reply@example.test', BETTER_AUTH_URL: 'https://photo.example.test' } as unknown as AppEnv;
    return { send, env, deliver: createResetEmailSender(env)! };
  }
  it('sends to the account email with a fixed callback, text and escaped HTML', async () => {
    const ctx = setup();
    await ctx.deliver({ user: { email: 'learner@example.test' }, url: 'https://photo.example.test/api/auth/reset-password/test-token?callbackURL=https://evil.example' });
    const message = ctx.send.mock.calls[0][0];
    expect(message.to).toBe('learner@example.test');
    expect(message.text).toContain('https://photo.example.test/reset-password#token=test-token');
    expect(message.text).not.toContain('/api/auth/reset-password/');
    expect(message.text).not.toContain('evil.example');
    expect(message.html).toContain('<br>');
    expect(message.html).toContain('<a href="https://photo.example.test/reset-password#token=test-token">');
  });
  it('rejects foreign reset origins and propagates delivery errors to the background monitor', async () => {
    const ctx = setup();
    await expect(ctx.deliver({ user: { email: 'learner@example.test' }, url: 'https://evil.example/api/auth/reset-password/test' })).rejects.toThrow();
    expect(ctx.send).not.toHaveBeenCalled();
    ctx.send.mockRejectedValue(new Error('unavailable'));
    await expect(ctx.deliver({ user: { email: 'learner@example.test' }, url: 'https://photo.example.test/api/auth/reset-password/test' })).rejects.toThrow();
  });
  it('does not enable delivery without its required binding and configuration', () => {
    expect(createResetEmailSender({} as AppEnv)).toBeUndefined();
  });
});
