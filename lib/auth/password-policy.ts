import type { BetterAuthOptions } from 'better-auth';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

type PasswordOptions = NonNullable<BetterAuthOptions['emailAndPassword']>;

// Supply a real mail delivery callback when the sending service is configured.
// Without it Better Auth rejects reset requests with RESET_PASSWORD_DISABLED.
export function passwordOptions(sendResetPassword?: PasswordOptions['sendResetPassword']): PasswordOptions {
  return {
    enabled: true,
    password: { hash: hashPassword, verify: verifyPassword },
    minPasswordLength: 8,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 15 * 60,
    revokeSessionsOnPasswordReset: true,
    ...(sendResetPassword ? { sendResetPassword } : {})
  };
}

export const verificationOptions = {
  storeIdentifier: 'hashed',
  storeInDatabase: true
} satisfies BetterAuthOptions['verification'];
