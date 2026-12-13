'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { apiFetch } from '@/lib/api/fetcher';
import { getAccessToken } from '@/lib/auth/token-store';
import type { ReadOnlyDiff } from '@/lib/diff/read-only';
import { EntryDiffComparison } from '@/components/EntryDiffComparison';
import { useLanguage } from '@/components/LanguageProvider';
import { Loading } from '@/components/Loading';
import { DeferredPhoto } from '@/components/DeferredPhoto';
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
};

function EntryActions({ entry, deleting, onDelete }: {
  entry: EntryItem;
  deleting: boolean;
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
      <Link href={href} className="entry-open-btn" aria-label={label} title={label}>
        <Icon name={exported ? 'arrow-right' : 'edit'} />
        <span>{label}</span>
      </Link>
      <button
        type="button"
        className="entry-delete"
        onClick={onDelete}
        disabled={deleting}
        aria-label={t('このエントリーを削除', 'Supprimer cette entrée')}
        title={t('このエントリーを削除', 'Supprimer cette entrée')}
      >
        <Icon name="trash" />
        <span>{t('削除', 'Supprimer')}</span>
      </button>
    </div>
  );
}

function EntryAccordion({ entry, deleting, onDelete, children }: {
  entry: EntryItem;
  deleting: boolean;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const inlineActions = !entry.is_local_draft && entry.entry_photos?.length === 1;
  const actions = <EntryActions entry={entry} deleting={deleting} onDelete={onDelete} />;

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
  const canCompare = open && !entry.is_local_draft && Boolean(photo.final_fr);
  const hasChanges = diff && diff.before !== diff.after;
  const comparisonLabel = comparing ? t('比較を隠す', 'Texte final seul') : t('比較する', 'Comparer');

  useEffect(() => {
    if (!canCompare || failed || diff) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch<{ diff: ReadOnlyDiff }>(`/api${photoPath}/diff`, { signal })
      .then((result) => { if (!signal.aborted) setDiff(result.diff); })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [canCompare, photoPath, failed, diff]);

  const tools = (multiple || children) && (
    <div className="entry-photo-tools">
      {multiple && (
        <h2>
          {!entry.is_local_draft ? (
            <Link
              href={{ pathname: entryPath, query: { photo: photo.id } }}
              className="entry-photo-link"
              aria-label={t(`${caption}を${openLabel}`, `${openLabel} la photo ${photo.position}`)}
              title={openLabel}
            >
              {caption}
              <Icon name={exported ? 'arrow-right' : 'edit'} width="15" height="15" />
            </Link>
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
        {comparing && hasChanges ? (
          <EntryDiffComparison diff={diff} />
        ) : photo.final_fr ? (
          <p className="entry-diff-text" lang="fr">{photo.final_fr}</p>
        ) : (
          <span className="status-note">{t('作成中', 'En cours')}</span>
        )}
        {canCompare && !diff && !failed && <Loading layout="comparison" label={t('比較を読み込み中', 'Chargement de la comparaison')} />}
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
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [localDraft, setLocalDraft] = useState<EntryItem | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<(typeof statusOptions)[number]['value']>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace('/login');
      return;
    }

    let active = true;
    const raw = window.localStorage.getItem(NEW_ENTRY_DRAFT_STORAGE_KEY);
    let parsed: LocalNewEntryDraft | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as LocalNewEntryDraft) : null;
    } catch {
      parsed = null;
    }

    loadIndexedDraft()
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
      });

    apiFetch<{ entries: EntryItem[] }>('/api/entries')
      .then((res) => setEntries(res.entries))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));

    return () => {
      active = false;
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
      if (!confirm(t('この端末の作成途中データを削除します。よろしいですか？', 'Supprimer ce brouillon local de cet appareil ?'))) {
        return;
      }
      window.localStorage.removeItem(NEW_ENTRY_DRAFT_STORAGE_KEY);
      void clearIndexedDraft().catch(() => undefined);
      setLocalDraft(null);
      return;
    }

    if (
      !confirm(
        t(
          `「${entry.title_fr}」を削除します。写真・メモ・エクスポートも削除されます。よろしいですか？`,
          `Supprimer « ${entry.title_fr} » ? Les photos, notes et exports seront aussi supprimés.`
        )
      )
    ) {
      return;
    }
    setDeletingId(entry.id);
    setError(null);
    try {
      await apiFetch(`/api/entries/${entry.id}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((item) => item.id !== entry.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingId(null);
    }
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
          <label className="icon-field">
            <Icon name="search" />
            <span className="visually-hidden">{t('検索', 'Recherche')}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('エントリーを検索', 'Rechercher une entrée')}
            />
          </label>
          <label className="icon-field status-filter">
            <Icon name="filter" />
            <span className="visually-hidden">{t('ステータス', 'Statut')}</span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {query || statusFilter !== 'ALL' ? (
          <div className="filter-summary" role="status">
            <span>{t(`${filteredEntries.length} 件`, `${filteredEntries.length} résultat(s)`)}</span>
            <button type="button" onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
              {t('クリア', 'Effacer')}
            </button>
          </div>
        ) : null}

        <div className="entry-list">
          {loading ? (
            <Loading layout="entries" label={t('エントリーを読み込み中', 'Chargement des entrées')} />
          ) : filteredEntries.length ? (
            filteredEntries.map((entry) => {
              const cover = entry.photo_preview_url ?? entry.entry_photos?.[0]?.photo_preview_url;
              return (
                <EntryAccordion
                  key={entry.id}
                  entry={entry}
                  deleting={deletingId === entry.id}
                  onDelete={() => void deleteEntry(entry)}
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
                        <time dateTime={entry.updated_at} title={new Date(entry.updated_at).toLocaleString(language === 'fr' ? 'fr-FR' : 'ja-JP')}>
                          {formatUpdatedAt(entry.updated_at)}
                        </time>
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
            })
          ) : (
            <p className="empty-state">
              <Icon name={orderedEntries.length ? 'search' : 'image'} />
              {orderedEntries.length
                ? t('条件に合うエントリーがありません。', 'Aucune entrée ne correspond aux critères.')
                : t('写真から、最初のエントリーを。', 'Créez votre première entrée à partir d’une photo.')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
