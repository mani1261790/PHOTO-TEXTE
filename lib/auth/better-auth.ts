import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createResetEmailSender } from '@/lib/auth/reset-email';
import { hashPassword, verifyAndUpgradePassword } from '@/lib/auth/password';
import { betterAuth } from 'better-auth';

import { getAppEnv, getRuntimeSecret } from '@/lib/cloudflare/context';
import { passwordOptions, verificationOptions } from '@/lib/auth/password-policy';

export async function createAuth() {
  const env = await getAppEnv();
  const configuredUrl = env.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL;

  const { ctx } = await getCloudflareContext({ async: true });
  if (process.env.NODE_ENV === 'production' && (!configuredUrl || new URL(configuredUrl).protocol !== 'https:')) {
    throw new Error('A fixed HTTPS BETTER_AUTH_URL is required');
  }
  const emailAndPassword = passwordOptions(createResetEmailSender(env));
  emailAndPassword.password = {
    hash: hashPassword,
    verify: (input) => verifyAndUpgradePassword(env.DB, input)
  };
  return betterAuth({
    database: env.DB,
    secret: getRuntimeSecret(env, 'BETTER_AUTH_SECRET'),
    baseURL: configuredUrl && !configuredUrl.includes('localhost')
      ? configuredUrl
      : {
          allowedHosts: ['localhost', '127.0.0.1'],
          protocol: 'auto'
        },
    emailAndPassword,
    verification: verificationOptions,
    advanced: {
      backgroundTasks: {
        handler: (promise) => ctx.waitUntil(promise.catch(() => {
          // Never log addresses, reset URLs, tokens, or provider error payloads.
          console.error('auth_background_delivery_failed');
        }))
      },
      database: {
        generateId: 'uuid'
      },
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip']
      },
      useSecureCookies: configuredUrl ? configuredUrl.startsWith('https://') : undefined
    }
  });
}
