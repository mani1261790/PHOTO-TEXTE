'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';

import { apiFetch } from '@/lib/api/fetcher';
import { clearAccessToken } from '@/lib/auth/token-store';
import { useLanguage } from '@/components/LanguageProvider';
import { Loading } from '@/components/Loading';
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
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<Profile>('/api/me')
      .then((data) => setProfile({ ...data, email: data.email ?? '' }))
      .catch((err) => setError(err.message));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);

    try {
      const updated = await apiFetch<Profile>('/api/me', {
        method: 'PUT',
        body: JSON.stringify({ ...profile, service_language: language })
      });
      setProfile(updated);
      router.push('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function onDeleteAccount() {
    if (
      !confirm(
        t(
          'アカウントと全エントリー・画像・エクスポートを完全に削除します。よろしいですか？',
          'Le compte, toutes les entrées, images et exports seront supprimés. Continuer ?'
        )
      )
    ) {
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/me', { method: 'DELETE' });
      clearAccessToken();
      router.push('/login');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!profile) {
    return error ? <p className="error" role="alert">{error}</p> : (
      <Loading layout="form" label={t('プロフィールを読み込み中', 'Chargement du profil')} />
    );
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <h1>{t('設定', 'Paramètres')}</h1>
      </header>
      <div className="card form-card settings-form">
        <form onSubmit={onSubmit}>
          <label>
            {t('メールアドレス', 'Adresse e-mail')}
            <input
              type="email"
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              required
            />
          </label>
          <label>
            {t('表示名', 'Nom affiché')}
            <input
              value={profile.display_name ?? ''}
              onChange={(e) => setProfile({ ...profile, display_name: e.target.value || null })}
            />
            <span className="field-meta">
              {t('提出資料に表示されます（任意）。', 'Sur les documents remis (facultatif).')}
            </span>
          </label>
          <label>
            {t('文法上の性', 'Genre grammatical')}
            <select
              value={profile.grammatical_gender}
              onChange={(e) =>
                setProfile({ ...profile, grammatical_gender: e.target.value as Profile['grammatical_gender'] })
              }
            >
              <option value="male">{t('男性', 'Masculin')}</option>
              <option value="female">{t('女性', 'Féminin')}</option>
              <option value="neutral">{t('中性', 'Neutre')}</option>
              <option value="auto">{t('自動', 'Auto')}</option>
            </select>
          </label>
          <label>
            {t('CEFRレベル', 'Niveau CECR')}
            <select
              value={profile.cefr_level}
              onChange={(e) =>
                setProfile({ ...profile, cefr_level: e.target.value as Profile['cefr_level'] })
              }
            >
              <option value="A1">{t('A1 · 入門', 'A1 · Découverte')}</option>
              <option value="A2">{t('A2 · 初級', 'A2 · Élémentaire')}</option>
              <option value="B1">{t('B1 · 中級', 'B1 · Intermédiaire')}</option>
              <option value="B2">{t('B2 · 中上級', 'B2 · Avancé')}</option>
              <option value="C1">{t('C1 · 上級', 'C1 · Autonome')}</option>
              <option value="C2">{t('C2 · 熟達', 'C2 · Maîtrise')}</option>
            </select>
            <span className="field-meta">
              {t('このレベルに合わせて文章を整えます。', 'Le texte est adapté à ce niveau.')}
            </span>
          </label>
          <button type="submit" disabled={saving}>
            <Icon name="check" />
            {saving ? t('保存中...', 'Enregistrement...') : t('保存', 'Enregistrer')}
          </button>
        </form>
        <p className="danger-zone">
          <button type="button" onClick={onDeleteAccount} disabled={saving} className="link-danger">
            {t('アカウントを削除する', 'Supprimer le compte')}
          </button>
        </p>
        {error ? <p className="error">{error}</p> : null}
      </div>
    </div>
  );
}
