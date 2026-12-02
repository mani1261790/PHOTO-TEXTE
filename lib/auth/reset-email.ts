import type { AppEnv } from '@/lib/cloudflare/context';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}
export function createResetEmailSender(env: AppEnv) {
  const from = env.AUTH_EMAIL_FROM;
  const origin = env.BETTER_AUTH_URL;
  if ((!env.RESEND_API_KEY && !env.AUTH_EMAIL) || !from || !origin) return undefined;
  const email = env.AUTH_EMAIL;
  return async ({ user, url }: { user: { email: string }; url: string }) => {
    const link = new URL(url);
    if (link.origin !== new URL(origin).origin || link.protocol !== 'https:' || !link.pathname.startsWith('/api/auth/reset-password/')) {
      throw new Error('Invalid password reset URL');
    }
    // Fragments are not sent in HTTP requests, access logs, or referrer headers.
    const token = link.pathname.slice('/api/auth/reset-password/'.length);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(token)) throw new Error('Invalid reset token');
    const resetLink = new URL('/reset-password', origin);
    resetLink.hash = new URLSearchParams({ token }).toString();
    const text = `PHOTO-TEXTE\n\nパスワードを再設定するには、15分以内に次のリンクを開いてください。\nPour réinitialiser votre mot de passe, ouvrez ce lien dans les 15 minutes.\n\n${resetLink.href}\n\nこの操作に心当たりがない場合は、このメールを無視してください。\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.`;
    const message = {
      from: { email: from, name: 'PHOTO-TEXTE' },
      to: user.email,
      subject: 'PHOTO-TEXTE — パスワード再設定 / Réinitialisation du mot de passe',
      text,
      html: `<p>${escapeHtml(text).replace(escapeHtml(resetLink.href), `<a href="${escapeHtml(resetLink.href)}">${escapeHtml(resetLink.href)}</a>`).replace(/\n/g, '<br>')}</p>`
    };
    if (env.RESEND_API_KEY) {
      // Do not follow redirects with credentials or include provider payloads in errors.
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ...message, from: `PHOTO-TEXTE <${from}>`, to: [user.email] })
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Reset email delivery failed (HTTP ${response.status})`);
      }
      const result: unknown = await response.json();
      if (!result || typeof result !== 'object' || !('id' in result) || typeof result.id !== 'string' || !result.id) {
        throw new Error('Reset email delivery acknowledgement missing');
      }
      return;
    }
    await email!.send(message);
  };
}
