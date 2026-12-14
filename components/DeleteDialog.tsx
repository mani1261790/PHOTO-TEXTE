'use client';

import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { useLanguage } from '@/components/LanguageProvider';

type DeleteDialogProps = {
  title: string;
  children: ReactNode;
  onDismiss: () => void;
  onConfirm: () => Promise<void>;
};

export function DeleteDialog({ title, children, onDismiss, onConfirm }: DeleteDialogProps) {
  const { language } = useLanguage();
  const fr = language === 'fr';
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function handleConfirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onDismiss();
    } catch (err) {
      const fallback = fr ? 'Échec de la suppression.' : '削除できませんでした。';
      setError(err instanceof Error && err.message ? err.message : fallback);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="delete-dialog"
      aria-labelledby={id}
      aria-describedby={id + '-description'}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onDismiss();
      }}
    >
      <div className="delete-dialog-body">
        <h2 id={id}>{title}</h2>
        <p id={id + '-description'}>{children}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="delete-dialog-actions">
          <button type="button" className="btn-secondary" disabled={busy} onClick={onDismiss}>
            {fr ? 'Annuler' : 'キャンセル'}
          </button>
          <button type="button" className="btn-danger" disabled={busy} onClick={handleConfirm}>
            <Icon name="trash" />
            {busy ? (fr ? 'Suppression…' : '削除中…') : (fr ? 'Supprimer' : '削除')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
