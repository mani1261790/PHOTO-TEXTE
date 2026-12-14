'use client';

import { Hint } from '@/components/Hint';
import { Dropdown } from '@/components/Dropdown';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { apiFetch } from '@/lib/api/fetcher';
import { getAccessToken } from '@/lib/auth/token-store';
import type { ReadOnlyDiff } from '@/lib/diff/read-only';
import { EntryDiffComparison } from '@/components/EntryDiffComparison';
import { useLanguage } from '@/components/LanguageProvider';
import { Loading } from '@/components/Loading';
import { DeferredPhoto } from '@/components/DeferredPhoto';
import { DeleteDialog } from '@/components/DeleteDialog';
import { Icon } from '@/components/Icon';

const NEW_ENTRY_DRAFT_STORAGE_KEY = 'photo-texte:new-entry-draft:v1';
const NEW_ENTRY_DRAFT_DB = 'photo-texte-drafts';
const NEW_ENTRY_DRAFT_STORE = 'new-entry';
const NEW_ENTRY_DRAFT_ID = 'current';

type LocalNewEntryDraft = {
  titleFr: string;
  draftByPhotoKey: Record<string, string>;
  updatedAt: string;
};

type IndexedPhotoDraft = {
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
  draftFr: string;
};

type IndexedNewEntryDraft = {
  id: string;
  titleFr: string;
  photos: IndexedPhotoDraft[];
  updatedAt: string;
};

type EntryItem = {
  id: string;
  title_fr: string;
  status: string;
  final_fr: string | null;
  photo_preview_url: string | null;
  entry_photos: {
    id: string;
    position: number;
    final_fr: string | null;
    photo_preview_url: string | null;
  }[];
  updated_at: string;
  is_local_draft?: boolean;
  hasIndexedDraft?: boolean;
};

function EntryActions({ entry, onDelete }: {
  entry: EntryItem;
  onDelete: () => void;
}) {
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === 'fr' ? fr : ja);
  const exported = entry.status === 'EXPORTED';
  const label = entry.is_local_draft || !entry.entry_photos?.length
    ? t('編集を続ける', 'Reprendre')
    : exported ? t('開く', 'Ouvrir') : t('編集', 'Modifier');
  const singlePhoto = entry.entry_photos?.length === 1 ? entry.entry_photos[0] : null;
  const href = entry.is_local_draft ? '/entries/new' : {
    pathname: `/entries/${entry.id}`,
    query: singlePhoto ? { photo: singlePhoto.id } : undefined,
  };

  return (
    <div className="entry-actions">
      <Hint text={label}>
        <Link href={href} className="entry-open-btn" aria-label={label}>
          <Icon name={exported ? 'arrow-right' : 'edit'} />
          <span>{label}</span>
        </Link>
      </Hint>
      <Hint text={t('このエントリーを削除', 'Supprimer cette entrée')}>
        <button
          type="button"
          className="entry-delete"
          onClick={onDelete}
          aria-label={t('このエントリーを削除', 'Supprimer cette entrée')}
        >
          <Icon name="trash" />
          <span>{t('削除', 'Supprimer')}</span>
        </button>
      </Hint>
    </div>
  );
}

function EntryAccordion({ entry, onDelete, children }: {
  entry: EntryItem;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const inlineActions = !entry.is_local_draft && entry.entry_photos?.length === 1;
  const actions = <EntryActions entry={entry} onDelete={onDelete} />;

  return (
    <details className="accordion-card" onToggle={(event) => setOpen(event.currentTarget.open)}>
      {children}
      <div className="accordion-body">
        {entry.entry_photos?.map((photo) => (
          <EntryPhotoRow key={photo.id} entry={entry} photo={photo} open={open}>
            {inlineActions && actions}
          </EntryPhotoRow>
        ))}
        {!inlineActions && actions}
      </div>
    </details>
  );
}

function EntryPhotoRow({ entry, photo, open, children }: {
  entry: EntryItem;
  photo: EntryItem['entry_photos'][number];
  open: boolean;
  children?: React.ReactNode;
}) {
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === 'fr' ? fr : ja);
  const [comparing, setComparing] = useState(true);
  const [diff, setDiff] = useState<ReadOnlyDiff | null>(null);
  const [failed, setFailed] = useState(false);
  const caption = t(`写真 ${photo.position}`, `Photo ${photo.position}`);
  const entryPath = `/entries/${entry.id}`;
  const photoPath = photo.id === entry.id ? entryPath : `${entryPath}/photos/${photo.id}`;
  const exported = entry.status === 'EXPORTED';
  const openLabel = exported ? t('開く', 'Ouvrir') : t('編集', 'Modifier');

  const multiple = entry.entry_photos.length > 1;
  // <details> reveals its contents before React receives the toggle event.
  // Only the request should wait for that event, not the placeholder.
  const canCompare = !entry.is_local_draft && Boolean(photo.final_fr);
  const awaitingComparison = canCompare && !diff && !failed;
  const hasChanges = diff && diff.before !== diff.after;
  const comparisonLabel = comparing ? t('比較を隠す', 'Texte final seul') : t('比較する', 'Comparer');

  useEffect(() => {
    if (!open || !awaitingComparison) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch<{ diff: ReadOnlyDiff }>(`/api${photoPath}/diff`, { signal })
      .then((result) => { if (!signal.aborted) setDiff(result.diff); })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open, awaitingComparison, photoPath]);

  const tools = (multiple || children) && (
    <div className="entry-photo-tools">
      {multiple && (
        <h2>
          {!entry.is_local_draft ? (
            <Hint text={openLabel}>
              <Link
                href={{ pathname: entryPath, query: { photo: photo.id } }}
                className="entry-photo-link"
                aria-label={t(`${caption}を${openLabel}`, `${openLabel} la photo ${photo.position}`)}
              >
                {caption}
                <Icon name={exported ? 'arrow-right' : 'edit'} width="15" height="15" />
              </Link>
            </Hint>
          ) : caption}
        </h2>
      )}
      {hasChanges && (
        <button
          type="button"
          className="entry-diff-btn"
          aria-label={multiple ? `${caption} · ${comparisonLabel}` : comparisonLabel}
          aria-expanded={comparing}
          aria-controls={`copy-${entry.id}-${photo.id}`}
          onClick={() => setComparing((visible) => !visible)}
        >
          <Icon name={comparing ? 'text' : 'columns'} />
          <span>{comparisonLabel}</span>
        </button>
      )}
      {children}
    </div>
  );

  return (
    <section className="entry-photo-row" aria-label={caption}>
      {multiple && tools}
      <div className="entry-photo-copy" id={`copy-${entry.id}-${photo.id}`}>
        {awaitingComparison ? (
          <Loading layout="comparison" label={t('比較を読み込み中', 'Chargement de la comparaison')} />
        ) : comparing && hasChanges ? (
          <EntryDiffComparison diff={diff} />
        ) : photo.final_fr ? (
          <p className="entry-diff-text" lang="fr">{photo.final_fr}</p>
        ) : (
          <span className="status-note">{t('作成中', 'En cours')}</span>
        )}
        {comparing && failed && (
          <div className="entry-diff-error" role="alert">
            {t('比較を読み込めませんでした。', 'Comparaison indisponible.')}
            <button type="button" onClick={() => setFailed(false)}>{t('再試行', 'Réessayer')}</button>
          </div>
        )}
      </div>
      {!multiple && tools}
    </section>
  );
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(NEW_ENTRY_DRAFT_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(NEW_ENTRY_DRAFT_STORE)) {
        db.createObjectStore(NEW_ENTRY_DRAFT_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadIndexedDraft(): Promise<IndexedNewEntryDraft | null> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(NEW_ENTRY_DRAFT_STORE, 'readonly');
    const store = tx.objectStore(NEW_ENTRY_DRAFT_STORE);
    const req = store.get(NEW_ENTRY_DRAFT_ID);
    req.onsuccess = () => {
      resolve((req.result as IndexedNewEntryDraft | undefined) ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

async function clearIndexedDraft(): Promise<void> {
  const db = await openDraftDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(NEW_ENTRY_DRAFT_STORE, 'readwrite');
    tx.objectStore(NEW_ENTRY_DRAFT_STORE).delete(NEW_ENTRY_DRAFT_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function EntriesDashboard() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === 'fr' ? fr : ja);
  const statusOptions = [
    { value: 'ALL', label: t('すべて', 'Tous') },
    { value: 'DRAFT_FR', label: t('下書き中', 'Brouillon') },
    { value: 'JP_AUTO_READY', label: t('日本語文確認', 'Vérif. JP') },
    { value: 'JP_INTENT_LOCKED', label: t('最終文生成中', 'Final en cours') },
    { value: 'FINAL_FR_READY', label: t('提出準備完了', 'Prêt à remettre') },
    { value: 'EXPORTED', label: t('出力済み', 'Exporté') }
  ] as const;
  const [entries, setEntries] = useState<EntryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EntryItem | null>(null);
  const [localDraft, setLocalDraft] = useState<EntryItem | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<(typeof statusOptions)[number]['value']>('ALL');
  const [listLoading, setListLoading] = useState(true);
  const [draftLoading, setDraftLoading] = useState(true);
  const loading = listLoading || (draftLoading && (statusFilter === 'ALL' || statusFilter === 'DRAFT_FR'));

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace('/login');
      return;
    }

    let active = true;
    const controller = new AbortController();
    let parsed: LocalNewEntryDraft | null = null;
    try {
      const raw = window.localStorage.getItem(NEW_ENTRY_DRAFT_STORAGE_KEY);
      parsed = raw ? (JSON.parse(raw) as LocalNewEntryDraft) : null;
    } catch {
      parsed = null;
    }

    void loadIndexedDraft()
      .then((indexed) => {
        if (!active) return;

        const indexedTitle = indexed?.titleFr?.trim() ?? '';
        const storageTitle = parsed?.titleFr?.trim() ?? '';
        const hasAnyTitle = Boolean(indexedTitle || storageTitle);

        const fromIndexed = (indexed?.photos ?? []).map((photo, idx) => ({
          id: `__local_photo_${idx + 1}__`,
          position: idx + 1,
          final_fr: photo.draftFr ?? null,
          photo_preview_url: idx === 0 ? URL.createObjectURL(photo.blob) : null
        }));

        const fromStorage = Object.values(parsed?.draftByPhotoKey ?? {})
          .filter((text) => Boolean(text.trim()))
          .map((text, idx) => ({
            id: `__local_photo_${idx + 1}__`,
            position: idx + 1,
            final_fr: text,
            photo_preview_url: null
          }));

        const entryPhotos = fromIndexed.length ? fromIndexed : fromStorage;
        const hasAnyContent = hasAnyTitle || entryPhotos.length > 0;

        if (!hasAnyContent) {
          setLocalDraft(null);
          return;
        }

        const title =
          indexedTitle ||
          storageTitle ||
          t('作成途中の新規エントリー', 'Nouveau brouillon local');

        setLocalDraft({
          id: '__local_new_entry__',
          title_fr: title,
          status: 'DRAFT_FR',
          final_fr: null,
          photo_preview_url: entryPhotos[0]?.photo_preview_url ?? null,
          entry_photos: entryPhotos,
          updated_at: indexed?.updatedAt || parsed?.updatedAt || new Date().toISOString(),
          hasIndexedDraft: Boolean(indexed),
          is_local_draft: true
        });
      })
      .catch(() => {
        if (!active) return;
        const drafts = Object.values(parsed?.draftByPhotoKey ?? {}).filter((text) => Boolean(text.trim()));
        if (!parsed?.titleFr?.trim() && !drafts.length) {
          setLocalDraft(null);
          return;
        }
        setLocalDraft({
          id: '__local_new_entry__',
          title_fr: parsed?.titleFr?.trim() || t('作成途中の新規エントリー', 'Nouveau brouillon local'),
          status: 'DRAFT_FR',
          final_fr: null,
          photo_preview_url: null,
          entry_photos: drafts.map((text, idx) => ({
            id: `__local_photo_${idx + 1}__`,
            position: idx + 1,
            final_fr: text,
            photo_preview_url: null
          })),
          updated_at: parsed?.updatedAt || new Date().toISOString(),
          is_local_draft: true
        });
      })
      .finally(() => { if (active) setDraftLoading(false); });

    void apiFetch<{ entries: EntryItem[] }>('/api/entries', { signal: controller.signal })
      .then((res) => { if (active) setEntries(res.entries); })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setListLoading(false); });

    return () => {
      active = false;
      controller.abort();
    };
  }, [router, language]);

  useEffect(() => {
    return () => {
      for (const photo of localDraft?.entry_photos ?? []) {
        if (!photo.photo_preview_url?.startsWith('blob:')) continue;
        try {
          URL.revokeObjectURL(photo.photo_preview_url);
        } catch {
          // no-op
        }
      }
    };
  }, [localDraft]);

  const orderedEntries = useMemo(
    () => [...(localDraft ? [localDraft] : []), ...entries].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
    [entries, localDraft]
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orderedEntries.filter((entry) => {
      const statusOk = statusFilter === 'ALL' || entry.status === statusFilter;
      const photoQueryOk = entry.entry_photos?.some((photo) =>
        (photo.final_fr ?? '').toLowerCase().includes(q)
      );
      const queryOk =
        !q ||
        entry.title_fr.toLowerCase().includes(q) ||
        (entry.final_fr ?? '').toLowerCase().includes(q) ||
        Boolean(photoQueryOk);
      return statusOk && queryOk;
    });
  }, [orderedEntries, query, statusFilter]);

  async function deleteEntry(entry: EntryItem) {
    if (entry.is_local_draft) {
      if (entry.hasIndexedDraft) await clearIndexedDraft();
      window.localStorage.removeItem(NEW_ENTRY_DRAFT_STORAGE_KEY);
      setLocalDraft(null);
      return;
    }

    setError(null);
    await apiFetch(`/api/entries/${entry.id}`, { method: 'DELETE' });
    setEntries((prev) => prev.filter((item) => item.id !== entry.id));
  }

  function formatUpdatedAt(value: string) {
    const date = new Date(value);
    const diffMs = Date.now() - date.getTime();
    const minute = 60_000;
    const hour = minute * 60;
    const day = hour * 24;
    if (diffMs < hour) {
      return language === 'fr'
        ? `il y a ${Math.max(1, Math.floor(diffMs / minute))} min`
        : `${Math.max(1, Math.floor(diffMs / minute))}分前`;
    }
    if (diffMs < day) {
      return language === 'fr'
        ? `il y a ${Math.floor(diffMs / hour)} h`
        : `${Math.floor(diffMs / hour)}時間前`;
    }
    return language === 'fr' ? `il y a ${Math.floor(diffMs / day)} j` : `${Math.floor(diffMs / day)}日前`;
  }

  return (
    <div className="page-stack">
      <header className="page-heading entries-head">
        <h1>{t('エントリー', 'Entrées')}</h1>
        <Link href="/entries/new" className="btn-link-primary" aria-label={t('新規エントリー作成', 'Nouvelle entrée')}>
          <Icon name="plus" />
          {t('新規', 'Nouveau')}
        </Link>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <div className="entries-list-shell">
        <div className="list-toolbar">
          <div className="icon-field">
            <Icon name="search" />
            <input
              ref={searchRef}
              aria-label={t('検索', 'Recherche')}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('エントリーを検索', 'Rechercher')}
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                aria-label={t('検索をクリア', 'Effacer la recherche')}
                onClick={() => { setQuery(''); searchRef.current?.focus(); }}
              >
                <Icon name="close" width="16" height="16" />
              </button>
            )}
          </div>
          <Dropdown
            filter
            label={t('ステータス', 'Statut')}
            value={statusFilter}
            options={statusOptions}
            onChange={setStatusFilter}
          />
        </div>

        {query || statusFilter !== 'ALL' ? (
          <div className="filter-summary" role="status">
            <span>{!loading && !error && t(`${filteredEntries.length} 件`, `${filteredEntries.length} résultat(s)`)}</span>
            <button type="button" onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
              {t('クリア', 'Effacer')}
            </button>
          </div>
        ) : null}

        <div className="entry-list">
          {filteredEntries.map((entry) => {
            const cover = entry.photo_preview_url ?? entry.entry_photos?.[0]?.photo_preview_url;
            return (
              <EntryAccordion
                key={entry.id}
                entry={entry}
                onDelete={() => setDeleteTarget(entry)}
              >
                <summary className="accordion-head">
                  {cover ? (
                    <DeferredPhoto src={cover} entryId={entry.id} className="entry-cover" alt="" />
                  ) : (
                    <span className="entry-cover" aria-hidden="true"><Icon name="image" /></span>
                  )}
                  <div className="entry-summary-copy">
                    <strong>{entry.title_fr}</strong>
                    <div className="timeline-detail">
                      <Hint text={new Date(entry.updated_at).toLocaleString(language === 'fr' ? 'fr-FR' : 'ja-JP')}>
                        <time dateTime={entry.updated_at}>
                          {formatUpdatedAt(entry.updated_at)}
                        </time>
                      </Hint>
                    </div>
                    {entry.is_local_draft ? (
                      <div className="timeline-detail">
                        {t('この端末の下書き', 'Brouillon local (cet appareil)')}
                      </div>
                    ) : null}
                  </div>
                  <Icon name="chevron-down" className="accordion-chevron" />
                </summary>
              </EntryAccordion>
            );
          })}
          {loading && (
            <Loading
              layout="entries"
              compact={!listLoading || filteredEntries.length > 0}
              label={listLoading ? t('エントリーを読み込み中', 'Chargement des entrées') : t('下書きを読み込み中', 'Chargement du brouillon')}
            />
          )}
          {!loading && !error && !filteredEntries.length && (
            <p className="empty-state">
              <Icon name={orderedEntries.length ? 'search' : 'image'} />
              {orderedEntries.length
                ? t('条件に合うエントリーがありません。', 'Aucune entrée ne correspond aux critères.')
                : t('写真から、最初のエントリーを。', 'Créez votre première entrée à partir d’une photo.')}
            </p>
          )}
        </div>
      </div>
      {deleteTarget && (
        <DeleteDialog
          title={deleteTarget.is_local_draft
            ? t('下書きを削除しますか？', 'Supprimer le brouillon ?')
            : t('エントリーを削除しますか？', 'Supprimer l’entrée ?')}
          onDismiss={() => setDeleteTarget(null)}
          onConfirm={() => deleteEntry(deleteTarget)}
        >
          {deleteTarget.is_local_draft
            ? t(
                `この端末から「${deleteTarget.title_fr}」の下書きを削除します。この操作は取り消せません。`,
                `Le brouillon « ${deleteTarget.title_fr} » sera supprimé de cet appareil. Cette action est irréversible.`
              )
            : t(
                `「${deleteTarget.title_fr}」の写真、メモ、エクスポートも削除されます。この操作は取り消せません。`,
                `Les photos, notes et exports de « ${deleteTarget.title_fr} » seront aussi supprimés. Cette action est irréversible.`
              )}
        </DeleteDialog>
      )}
    </div>
  );
}
