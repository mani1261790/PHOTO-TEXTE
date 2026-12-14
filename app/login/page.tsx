'use client';

import { ValidatedInput } from '@/components/ValidatedInput';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { FormEvent, Suspense, useState, useTransition } from 'react';

import { apiFetch } from '@/lib/api/fetcher';
import { setAccessToken } from '@/lib/auth/token-store';
import { useLanguage } from '@/components/LanguageProvider';

type ProfileCheck = {
  created_at: string | null;
  updated_at: string | null;
};

type Mode = 'login' | 'signup';

function LoginContent({ initialMode }: { initialMode: Mode | null }) {
  const router = useRouter();
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === 'fr' ? fr : ja);
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [navigating, navigate] = useTransition();
  const busy = !mode || sending || navigating;

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    router.replace(nextMode === 'signup' ? '/login?mode=signup' : '/login');
  }

  async function routeAfterLogin() {
    try {
      const profile = await apiFetch<ProfileCheck>('/api/me');
      const hasConfigured = Boolean(
        profile?.created_at && profile?.updated_at && profile.created_at !== profile.updated_at
      );
      navigate(() => router.push(hasConfigured ? '/' : '/settings'));
    } catch (err) {
      navigate(() => router.push('/settings'));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    setSending(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body: Record<string, unknown> = { email, password };

      if (mode === 'signup') {
        body.display_name = displayName || undefined;
        body.grammatical_gender = 'auto';
        body.cefr_level = 'A2';
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });

      const json = await response.json().catch(() => ({})) as {
        authenticated?: boolean;
        error?: { message?: string };
      };
      if (!response.ok) {
        setError(json?.error?.message ?? t('認証に失敗しました。', "Échec de l'authentification."));
        return;
      }

      if (!json.authenticated) {
        setError(t('認証を完了できませんでした。', "Impossible de terminer l'authentification."));
        return;
      }

      setAccessToken('cookie-session');
      await routeAfterLogin();
    } catch {
      setError(t('通信に失敗しました。再度お試しください。', 'Erreur réseau. Veuillez réessayer.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <h1>{t('はじめる', 'Commencer')}</h1>
      </header>
      <div className="card">
        <div className="auth-switch">
          <button
            type="button"
            className={mode === 'login' ? '' : 'btn-secondary'}
            onClick={() => {
              setError(null);
              setNotice(null);
              switchMode('login');
            }}
            disabled={busy}
          >
            {t('ログイン', 'Connexion')}
          </button>
          <button
            type="button"
            className={mode === 'signup' ? '' : 'btn-secondary'}
            onClick={() => {
              setError(null);
              setNotice(null);
              switchMode('signup');
            }}
            disabled={busy}
          >
            {t('新規登録', 'Créer un compte')}
          </button>
        </div>
        <form key={mode} onSubmit={onSubmit}>
          <label>
            {t('メールアドレス', 'Adresse e-mail')}
            <ValidatedInput
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={busy}
            />
          </label>
          <label>
            {t('パスワード', 'Mot de passe')}
            <ValidatedInput
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
              disabled={busy}
            />
          </label>
          {mode === 'signup' ? (
            <label>
              {t('表示名（任意）', 'Nom affiché (optionnel)')}
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                disabled={busy}
              />
            </label>
          ) : null}
          {mode && <button type="submit" disabled={busy}>
            {busy
              ? t('処理中...', 'Traitement...')
              : mode === 'login'
                ? t('ログイン', 'Connexion')
                : t('アカウント作成', 'Créer un compte')}
          </button>}
        </form>
        {mode === 'login' ? (
          <p><Link href="/reset-password">{t('パスワードを忘れた方', 'Mot de passe oublié ?')}</Link></p>
        ) : null}
        {notice ? <p className="info-chip">{notice}</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </div>
    </div>
  );
}

function LoginFromUrl() {
  const params = useSearchParams();
  return <LoginContent initialMode={params.get('mode') === 'signup' ? 'signup' : 'login'} />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginContent initialMode={null} />}>
      <LoginFromUrl />
    </Suspense>
  );
}
