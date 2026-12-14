'use client';

import { Loading } from '@/components/Loading';
import { ValidatedInput } from '@/components/ValidatedInput';
import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';

import { useLanguage } from '@/components/LanguageProvider';
import { clearAccessToken } from '@/lib/auth/token-store';

export default function ResetPasswordPage() {
  const [invalidLink, setInvalidLink] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const tokenRead = useRef(false);
  useEffect(() => {
    if (tokenRead.current) return;
    tokenRead.current = true;
    const params = new URLSearchParams(window.location.search);
    setInvalidLink(Boolean(params.get('error')));
    setToken(new URLSearchParams(window.location.hash.slice(1)).get('token') ?? params.get('token'));
    // Keep bearer tokens only in component state, not browser history.
    window.history.replaceState(null, '', '/reset-password');
    setReady(true);
  }, []);
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => language === 'fr' ? fr : ja;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [completedReset, setCompletedReset] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (token && password !== confirmation) {
      setError(t('パスワードが一致しません。', 'Les mots de passe ne correspondent pas.'));
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${token ? 'reset-password' : 'request-password-reset'}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(token
          ? { token, newPassword: password }
          : { email, redirectTo: `${window.location.origin}/reset-password` })
      });
      const result = await response.json().catch(() => ({})) as { code?: string };
      if (!response.ok) {
        if (result.code === 'RESET_PASSWORD_DISABLED') {
          setError(t('現在、パスワード再設定のメール送信は利用できません。', "L’envoi d’e-mails de réinitialisation est actuellement indisponible."));
        } else if (response.status === 429) {
          setError(t('試行回数が多すぎます。しばらく待ってからお試しください。', 'Trop de tentatives. Veuillez réessayer plus tard.'));
        } else {
          setError(token
            ? t('再設定できませんでした。リンクの期限が切れているか、使用済みの可能性があります。新しいリンクを取得してください。', 'Impossible de réinitialiser le mot de passe. Le lien peut avoir expiré ou avoir déjà été utilisé. Demandez un nouveau lien.')
            : t('処理できませんでした。時間をおいて再度お試しください。', 'Impossible de traiter la demande. Veuillez réessayer plus tard.'));
        }
        return;
      }
      if (token) {
        setCompletedReset(true);
        clearAccessToken();
        setPassword('');
        setConfirmation('');
        // Remove the secret from the address bar after successful consumption.
        window.history.replaceState(null, '', '/reset-password');
      }
      setDone(true);
    } catch {
      setError(t('通信に失敗しました。接続を確認して再度お試しください。', 'Erreur réseau. Vérifiez votre connexion et réessayez.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack"><div className="card">
      <h1>{t('パスワード再設定', 'Réinitialiser le mot de passe')}</h1>
      {!ready ? <Loading layout="text" label={t('読み込み中', 'Chargement…')} /> : done ? <p role="status">{completedReset
        ? t('パスワードを変更しました。新しいパスワードでログインしてください。', 'Votre mot de passe a été modifié. Connectez-vous avec votre nouveau mot de passe.')
        : t('登録されているメールアドレスの場合、再設定リンクを送信します。メールをご確認ください。リンクの有効期限は15分です。', 'Si cette adresse est enregistrée, un lien de réinitialisation sera envoyé. Consultez vos e-mails. Le lien est valable 15 minutes.')}</p>
        : invalidLink ? <p role="alert">{t('リンクが無効か、有効期限が切れています。新しいリンクを取得してください。', 'Le lien est invalide ou a expiré. Demandez un nouveau lien.')}</p>
        : <form onSubmit={submit}>
          {token ? <>
            <label>{t('新しいパスワード（8〜128文字）', 'Nouveau mot de passe (8 à 128 caractères)')}
              <ValidatedInput type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required disabled={busy} />
            </label>
            <label>{t('新しいパスワード（確認）', 'Confirmer le nouveau mot de passe')}
              <ValidatedInput type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required disabled={busy} />
            </label>
          </> : <label>{t('登録したメールアドレス', 'Adresse e-mail du compte')}
            <ValidatedInput type="email" autoComplete="email" maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy} />
          </label>}
          <button type="submit" disabled={busy}>{busy ? t('処理中…', 'Traitement…') : token ? t('パスワードを変更', 'Modifier le mot de passe') : t('再設定リンクを送信', 'Envoyer le lien')}</button>
        </form>}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {!done && (token || invalidLink) ? <p><a href="/reset-password">{t('新しいリンクを取得', 'Demander un nouveau lien')}</a></p> : null}
      <p><Link href="/login">{t('ログインに戻る', 'Retour à la connexion')}</Link></p>
    </div></div>
  );
}
