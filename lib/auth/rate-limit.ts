import { createHmac } from 'node:crypto';
import { getAppEnv, getRuntimeSecret } from '@/lib/cloudflare/context';

export async function consumeLimit(db: D1Database, key: string, max: number, windowSeconds: number, now = Date.now()): Promise<boolean> {
  const result = await db.prepare(`INSERT INTO auth_rate_limits (key, count, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN expires_at <= ? THEN 1 ELSE count + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    RETURNING count`).bind(key, now + windowSeconds * 1000, now, now).first<{ count: number }>();
  return Boolean(result && result.count <= max);
}

const rules: Record<string, { group: string; ip: number; email: number; seconds: number }> = {
  '/login': { group: 'login', ip: 30, email: 10, seconds: 900 },
  '/sign-in/email': { group: 'login', ip: 30, email: 10, seconds: 900 },
  '/signup': { group: 'signup', ip: 5, email: 3, seconds: 3600 },
  '/sign-up/email': { group: 'signup', ip: 5, email: 3, seconds: 3600 },
  '/request-password-reset': { group: 'recovery', ip: 10, email: 3, seconds: 3600 },
  '/reset-password': { group: 'reset', ip: 10, email: 0, seconds: 900 }
};
const fail = (code: string, status: number, seconds?: number) => Response.json({ code }, {
  status, headers: { 'cache-control': 'no-store', ...(seconds ? { 'retry-after': String(seconds) } : {}) }
});

// Called by both custom login/signup routes and the Better Auth catch-all.
export async function guardAuthRequest(request: Request): Promise<Response | null> {
  if (request.method !== 'POST') return null;
  let path: string;
  try {
    path = decodeURIComponent(new URL(request.url).pathname).replace(/^\/api\/auth/, '').replace(/\/+$/, '');
  } catch { return fail('INVALID_PATH', 400); }
  const rule = rules[path];
  if (!rule) return null;
  const env = await getAppEnv();
  const configured = env.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL;
  const origin = configured ? new URL(configured).origin : new URL(request.url).origin;
  if (request.headers.get('origin') !== origin) return fail('INVALID_ORIGIN', 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return fail('INVALID_JSON', 400);
  const reader = request.clone().body?.getReader();
  let text = '';
  if (reader) {
    const decoder = new TextDecoder();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16_384) { void reader.cancel(); return fail('BODY_TOO_LARGE', 413); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('INVALID_JSON', 400);
    body = parsed as Record<string, unknown>;
  } catch { return fail('INVALID_JSON', 400); }
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const secret = getRuntimeSecret(env, 'BETTER_AUTH_SECRET');
  const key = (kind: string, value: string) => createHmac('sha256', secret).update(`${origin}:${rule.group}:${kind}:${value}`).digest('hex');
  try {
    await env.DB.prepare('DELETE FROM auth_rate_limits WHERE expires_at <= ?').bind(Date.now()).run();
    if (!await consumeLimit(env.DB, key('ip', ip), rule.ip, rule.seconds)) return fail('RATE_LIMITED', 429, rule.seconds);
    if (rule.email && typeof body.email === 'string') {
      if (!await consumeLimit(env.DB, key('email', body.email.trim().toLowerCase()), rule.email, rule.seconds)) return fail('RATE_LIMITED', 429, rule.seconds);
    }
  } catch { return fail('AUTH_TEMPORARILY_UNAVAILABLE', 503); }
  return null;
}
