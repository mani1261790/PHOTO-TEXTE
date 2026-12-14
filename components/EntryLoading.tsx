'use client';

import { useLanguage } from '@/components/LanguageProvider';
import { EntryProgress } from '@/components/EntryProgress';
import { Loading } from '@/components/Loading';

export default function EntryLoading({ title = null }: { title?: string | null }) {
  const { language } = useLanguage();
  return (
    <div className="page-stack editor-page">
      <EntryProgress title={title} current={null} />
      <Loading layout="form" label={language === 'fr' ? 'Chargement de l’entrée' : 'エントリーを読み込み中'} />
    </div>
  );
}
