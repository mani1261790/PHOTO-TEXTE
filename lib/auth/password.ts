import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { verifyPassword as verifyLegacyPassword } from 'better-auth/crypto';

// OWASP's 16 MiB scrypt profile; fixed allowlisted parameters prevent hash-driven DoS.
const PREFIX = 'scrypt$v1$16384$8$5$';
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 5, maxmem: 32 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error); else resolve(key);
    });
  });
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `${PREFIX}${salt}$${(await derive(password, salt)).toString('hex')}`;
}
export function isLegacyHash(hash: string): boolean {
  return /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash);
}
export async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  if (password.length > 128) return false;
  if (isLegacyHash(hash)) return verifyLegacyPassword({ hash, password });
  if (!hash.startsWith(PREFIX)) return false;
  const [salt, key, extra] = hash.slice(PREFIX.length).split('$');
  if (extra !== undefined || !/^[a-f0-9]{32}$/.test(salt ?? '') || !/^[a-f0-9]{128}$/.test(key ?? '')) return false;
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, 'hex'));
}

export async function verifyAndUpgradePassword(db: D1Database, input: { hash: string; password: string }): Promise<boolean> {
  if (!await verifyPassword(input)) return false;
  if (!isLegacyHash(input.hash)) return true;
  const upgraded = await hashPassword(input.password);
  const result = await db.prepare("UPDATE account SET password = ?, updatedAt = ? WHERE providerId = 'credential' AND password = ?")
    .bind(upgraded, Date.now(), input.hash).run();
  // Compare-and-swap: never overwrite a concurrent reset with an old password.
  return Boolean(result.meta.changes);
}
