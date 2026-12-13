'use client';

import { Icon } from '@/components/Icon';
import { useLanguage } from '@/components/LanguageProvider';
import type { ReadOnlyDiff } from '@/lib/diff/read-only';

type Props = {
  diff: ReadOnlyDiff;
  onChange?: (value: string) => void;
  saving?: boolean;
};

export function EntryDiffComparison({ diff, onChange, saving }: Props) {
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === 'fr' ? fr : ja);
  const finalLabel = t('最終文', 'Texte final');

  const renderSide = (side: 'before' | 'after') =>
    diff.tokens.map((token, index) => {
      if (token.kind === 'same') return token.value;
      if (token.kind === 'remove') {
        return side === 'before' ? <del key={index}>{token.value}</del> : null;
      }
      return side === 'after' ? <ins key={index}>{token.value}</ins> : null;
    });

  if (!onChange && diff.before === diff.after) {
    return (
      <div>
        <p className="entry-diff-text" lang="fr">{diff.after}</p>
        <span className="status-note" role="status">{t('変更なし', 'Aucune modification')}</span>
      </div>
    );
  }

  return (
    <div className="entry-diff-comparison">
      <div className="entry-diff-before">
        <h3>{t('下書き', 'Brouillon')}</h3>
        <p className="entry-diff-text" lang="fr">{renderSide('before')}</p>
      </div>
      <div className="entry-diff-after">
        <h3>{onChange ? <Icon name="edit" width="16" height="16" /> : null}{finalLabel}</h3>
        {onChange ? (
          <div className="diff-edit-field" lang="fr">
            {/* The mirror sizes the field and paints only the highlights. Native
                text, selection, undo, and IME input all belong to the textarea. */}
            <div className="entry-diff-text diff-edit-mirror" aria-hidden="true">{renderSide('after')}</div>
            <textarea
              className="entry-diff-text"
              aria-label={t('最終フランス語を編集', 'Modifier le français final')}
              rows={3}
              maxLength={8000}
              value={diff.after}
              readOnly={saving}
              onChange={(event) => onChange(event.currentTarget.value)}
            />
          </div>
        ) : (
          <p className="entry-diff-text" lang="fr">{renderSide('after')}</p>
        )}
      </div>
    </div>
  );
}
