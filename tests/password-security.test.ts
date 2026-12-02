import { describe, expect, it, vi } from 'vitest';
import { hashPassword as legacyHash } from 'better-auth/crypto';
import { hashPassword, verifyPassword, verifyAndUpgradePassword } from '@/lib/auth/password';

describe('versioned password hashes', () => {
  it('uses separate salts, verifies strong hashes, and rejects wrong passwords', async () => {
    const hash = await hashPassword('correct-password');
    expect(hash).toMatch(/^scrypt\$v1\$16384\$8\$5\$/);
    expect(await hashPassword('correct-password')).not.toBe(hash);
    expect(await verifyPassword({ hash, password: 'correct-password' })).toBe(true);
    expect(await verifyPassword({ hash, password: 'incorrect-password' })).toBe(false);
  });
  it('still verifies legacy hashes without accepting unknown or malformed parameters', async () => {
    const hash = await legacyHash('old-password');
    expect(await verifyPassword({ hash, password: 'old-password' })).toBe(true);
    expect(await verifyPassword({ hash, password: 'wrong-password' })).toBe(false);
    for (const hash of ['garbage', 'scrypt$v1$999999999$8$5$a$b', 'scrypt$v1$16384$8$5$broken', ':']) {
      expect(await verifyPassword({ hash, password: 'anything' })).toBe(false);
    }
  });
});

describe('legacy hash upgrade', () => {
  it('upgrades only after a correct password, and fails closed after a concurrent password change', async () => {
    const hash = await legacyHash('old-password');
    const run = vi.fn().mockResolvedValue({ meta: { changes: 1 } });
    const bind = vi.fn(() => ({ run }));
    const prepare = vi.fn(() => ({ bind }));
    const db = { prepare } as unknown as D1Database;
    expect(await verifyAndUpgradePassword(db, { hash, password: 'wrong-password' })).toBe(false);
    expect(prepare).not.toHaveBeenCalled();
    expect(await verifyAndUpgradePassword(db, { hash, password: 'old-password' })).toBe(true);
    expect(bind.mock.calls[0]).toEqual([expect.stringMatching(/^scrypt\$v1\$/), expect.any(Number), hash]);
    run.mockResolvedValue({ meta: { changes: 0 } });
    expect(await verifyAndUpgradePassword(db, { hash, password: 'old-password' })).toBe(false);
  });
});
