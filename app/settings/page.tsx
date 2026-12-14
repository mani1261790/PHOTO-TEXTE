'use client';

import { Dropdown } from '@/components/Dropdown';
import { ValidatedInput } from '@/components/ValidatedInput';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState, useTransition } from 'react';

import { apiFetch } from '@/lib/api/fetcher';
import { clearAccessToken } from '@/lib/auth/token-store';
import { useLanguage } from '@/components/LanguageProvider';
import { DeleteDialog } from '@/components/DeleteDialog';
import { Icon } from '@/components/Icon';

type Profile = {
  email: string;
  display_name: string | null;
  grammatical_gender: 'male' | 'female' | 'neutral' | 'auto';
  cefr_level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  service_language: 'ja' | 'fr';
};

export default function SettingsPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === 'fr' ? fr : ja);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [navigating, navigate] = useTransition();
  const saving = sending || navigating;

  useEffect(() => {
    apiFetch<Profile>('/api/me')
      .then((data) => setProfile({ ...data, email: data.email ?? '' }))
      .catch((err) => setError(err.message));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSending(true);
    setError(null);

    try {
      const updated = await apiFetch<Profile>('/api/me', {
        method: 'PUT',
        body: JSON.stringify({ ...profile, service_language: language })
      });
      setProfile(updated);
      navigate(() => router.push('/'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function onDeleteAccount() {
    await apiFetch('/api/me', { method: 'DELETE' });
    clearAccessToken();
    router.push('/login');
  }

  const loading = !profile && !error;

  return (
    <div className="page-stack settings-page">
      <header className="page-heading">
        <h1>{t('設定', 'Paramètres')}</h1>
      </header>
      <div className="card form-card settings-form">
        {loading && <span className="visually-hidden" role="status">{t('プロフィールを読み込み中', 'Chargement du profil')}</span>}
        <form aria-busy={loading} onSubmit={onSubmit}>
          <label>
            {t('メールアドレス', 'Adresse e-mail')}
            <ValidatedInput
              type="email"
              disabled={!profile}
              value={profile?.email ?? ''}
              onChange={(e) => profile && setProfile({ ...profile, email: e.target.value })}
              required
            />
          </label>
          <label>
            {t('表示名', 'Nom affiché')}
            <input
              disabled={!profile}
              value={profile?.display_name ?? ''}
              onChange={(e) => profile && setProfile({ ...profile, display_name: e.target.value || null })}
            />
            <span className="field-meta">
              {t('提出資料に表示されます（任意）。', 'Sur les documents remis (facultatif).')}
            </span>
          </label>
          <label>
            {t('文法上の性', 'Genre grammatical')}
            <Dropdown<Profile['grammatical_gender']>
              label={t('文法上の性', 'Genre grammatical')}
              value={profile?.grammatical_gender ?? null}
              onChange={(value) => profile && setProfile({ ...profile, grammatical_gender: value })}
              options={[
                { value: 'male', label: t('男性', 'Masculin') },
                { value: 'female', label: t('女性', 'Féminin') },
                { value: 'neutral', label: t('中性', 'Neutre') },
                { value: 'auto', label: t('自動', 'Auto') }
              ]}
            />
          </label>
          <label>
            {t('CEFRレベル', 'Niveau CECR')}
            <Dropdown<Profile['cefr_level']>
              label={t('CEFRレベル', 'Niveau CECR')}
              value={profile?.cefr_level ?? null}
              onChange={(value) => profile && setProfile({ ...profile, cefr_level: value })}
              options={[
                { value: 'A1', label: t('A1 · 入門', 'A1 · Découverte') },
                { value: 'A2', label: t('A2 · 初級', 'A2 · Élémentaire') },
                { value: 'B1', label: t('B1 · 中級', 'B1 · Intermédiaire') },
                { value: 'B2', label: t('B2 · 中上級', 'B2 · Avancé') },
                { value: 'C1', label: t('C1 · 上級', 'C1 · Autonome') },
                { value: 'C2', label: t('C2 · 熟達', 'C2 · Maîtrise') }
              ]}
            />
            <span className="field-meta">
              {t('このレベルに合わせて文章を整えます。', 'Le texte est adapté à ce niveau.')}
            </span>
          </label>
          <button type="submit" disabled={!profile || saving}>
            <Icon name="check" />
            {saving ? t('保存中...', 'Enregistrement...') : t('保存', 'Enregistrer')}
          </button>
        </form>
        <p className="danger-zone">
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={!profile || saving} className="link-danger">
            {t('アカウントを削除する', 'Supprimer le compte')}
          </button>
        </p>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>
      {confirmDelete && (
        <DeleteDialog
          title={t('アカウントを削除しますか？', 'Supprimer le compte ?')}
          onDismiss={() => setConfirmDelete(false)}
          onConfirm={onDeleteAccount}
        >
          {t(
            'すべてのエントリー、画像、エクスポートも削除されます。この操作は取り消せません。',
            'Toutes les entrées, images et exportations seront supprimées. Cette action est irréversible.'
          )}
        </DeleteDialog>
      )}
    </div>
  );
}
