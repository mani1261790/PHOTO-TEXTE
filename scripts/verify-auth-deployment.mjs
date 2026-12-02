import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const base = process.env.AUTH_VERIFY_URL;
assert(base && ['https://phototexte.noema-learn.uk', 'https://photo-texte-dev.mani1261790.workers.dev'].includes(base), 'Set AUTH_VERIFY_URL to a known deployment');
// CI can test the same production Worker through its existing workers.dev route.
// Origin validation remains tied to the canonical public URL.
const transport = process.env.AUTH_VERIFY_TRANSPORT_URL ?? base;
assert(transport === base || (base === 'https://phototexte.noema-learn.uk' && transport === 'https://photo-texte.mani1261790.workers.dev'), 'Unexpected verification transport');
console.log(`Verifying ${base} through ${transport}`);
const email = `deployment-check-${randomUUID()}@example.invalid`;
const password = randomBytes(24).toString('hex');
const profile = process.env.WRANGLER_PROFILE ? ['--profile', process.env.WRANGLER_PROFILE] : [];
const sql = (command) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--env', '', ...profile, '--command', command, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
const post = (path, body, origin = base) => fetch(transport + path, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
// A successful upload can precede route/asset propagation at a runner's edge.
// Retry only read-only page readiness; never mask failed authentication checks.
async function waitForPage(path) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(transport + path, { signal: AbortSignal.timeout(20_000) });
    await response.body?.cancel();
    if (response.status === 200) return;
    console.log(`Page readiness ${path}: HTTP ${response.status}, attempt ${attempt + 1}/12, mitigation=${response.headers.get('cf-mitigated') ?? 'none'}`);
    if (attempt === 11) assert.fail(`${path} unavailable: HTTP ${response.status}`);
    await new Promise(resolve => setTimeout(resolve, 5_000));
  }
}
let attemptedSignup = false;
try {
  for (const path of ['/login', '/reset-password']) await waitForPage(path);
  attemptedSignup = true;
  assert.equal((await post('/api/auth/signup', { email, password, display_name: 'Deployment verification' })).status, 201, 'Signup failed');
  const rows = sql(`SELECT substr(password,1,20) AS prefix FROM account WHERE providerId='credential' AND userId=(SELECT id FROM "user" WHERE email='${email}')`);
  assert.equal(rows[0].results[0]?.prefix, 'scrypt$v1$16384$8$5$', 'Unexpected password storage format');
  const login = await post('/api/auth/login', { email, password });
  assert.equal(login.status, 200, 'Versioned password login failed');
  assert.equal((await login.json()).authenticated, true);
  const cookies = login.headers.getSetCookie();
  assert(cookies.some(value => /HttpOnly/i.test(value) && /Secure/i.test(value)), 'Missing secure session cookie');
  const cookie = cookies.map(value => value.split(';')[0]).join('; ');
  assert.equal((await fetch(transport + '/api/me', { headers: { cookie }, signal: AbortSignal.timeout(20_000) })).status, 200, 'Authenticated session failed');
  assert.equal((await post('/api/auth/login', { email, password: randomBytes(24).toString('hex') })).status, 400, 'Wrong password not rejected');
  assert.equal((await post('/api/auth/login', { email, password }, 'https://untrusted.example')).status, 403, 'Foreign origin not rejected');
  console.log('Authentication smoke test passed: versioned hash, login, session, wrong password, origin, recovery page.');
} finally {
  if (attemptedSignup) {
    sql(`DELETE FROM "user" WHERE email='${email}' AND name='Deployment verification'`);
    console.log('Disposable verification account removed.');
  }
}
