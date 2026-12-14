"use client";

import { Hint } from "@/components/Hint";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { CorrectionAnnotationEditor } from "@/components/CorrectionAnnotationEditor";
import { EntryDiffComparison } from "@/components/EntryDiffComparison";
import { useLanguage } from "@/components/LanguageProvider";
import { EntryProgress } from "@/components/EntryProgress";
import EntryLoading from "@/components/EntryLoading";
import { Loading } from "@/components/Loading";
import { DeferredPhoto } from "@/components/DeferredPhoto";
import { Icon } from "@/components/Icon";
import { apiFetch } from "@/lib/api/fetcher";
import { getAccessToken } from "@/lib/auth/token-store";
import { computeReadOnlyDiff } from "@/lib/diff/read-only";
import { editStep, visitStep, type EditorStep, type PhotoProgress } from "@/lib/entries/editor-progress";
import {
  CorrectionAnnotations,
  emptyCorrectionAnnotations,
  normalizeCorrectionAnnotations,
} from "@/lib/learning/annotations";

type EntryStatus =
  | "DRAFT_FR"
  | "JP_AUTO_READY"
  | "JP_INTENT_LOCKED"
  | "FINAL_FR_READY"
  | "EXPORTED";

type Entry = {
  id: string;
  title_fr: string;
  status: EntryStatus;
};

type EntryPhoto = {
  id: string;
  entry_id: string;
  user_id: string;
  position: number;
  photo_asset_id: string;
  draft_fr: string;
  jp_auto: string | null;
  jp_intent: string | null;
  final_fr: string | null;
  learning_highlights: unknown;
  status: EntryStatus;
  created_at: string;
  updated_at: string;
  photo_preview_url: string | null;
};

type Memo = {
  id: string;
  memo_type: "TEACHER_FEEDBACK" | "SELF_NOTE";
  content: string;
};

function isDraftEditable(status: EntryStatus): boolean {
  return status === "DRAFT_FR" || status === "JP_AUTO_READY";
}

function deriveEditorStep(photo: EntryPhoto): EditorStep {
  if (photo.status === "JP_INTENT_LOCKED") return "jp_confirm";
  if (photo.final_fr || photo.status === "FINAL_FR_READY" || photo.status === "EXPORTED") {
    return "final";
  }
  if (photo.jp_auto) return "jp_edit";
  return "draft";
}

function isExportReady(photo: EntryPhoto): boolean {
  return (
    (photo.status === "FINAL_FR_READY" || photo.status === "EXPORTED") &&
    Boolean(photo.final_fr && photo.jp_auto && photo.jp_intent)
  );
}

function PhotoPreview({
  photo,
  unavailableLabel,
}: {
  photo: EntryPhoto;
  unavailableLabel: string;
}) {
  return photo.photo_preview_url ? (
    <DeferredPhoto
      entryId={photo.entry_id}
      unavailableLabel={unavailableLabel}
      src={photo.photo_preview_url}
      alt={`photo-${photo.position}`}
      className="editor-photo-preview"
    />
  ) : (
    <div className="editor-photo-placeholder">{unavailableLabel}</div>
  );
}

export function EntryWizard({ id, initialPhotoId }: { id: string; initialPhotoId?: string }) {
  const router = useRouter();
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === "fr" ? fr : ja);

  const [entry, setEntry] = useState<Entry | null>(null);
  const [titleFailed, setTitleFailed] = useState(false);
  const [photosLoaded, setPhotosLoaded] = useState(false);
  const [photos, setPhotos] = useState<EntryPhoto[]>([]);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(initialPhotoId ?? null);
  const [progressByPhotoId, setProgressByPhotoId] = useState<Record<string, PhotoProgress>>({});
  const [jpIntentDraftByPhotoId, setJpIntentDraftByPhotoId] = useState<Record<string, string>>({});
  const [finalDraftByPhotoId, setFinalDraftByPhotoId] = useState<Record<string, string>>({});
  const [generatedFinalByPhotoId, setGeneratedFinalByPhotoId] = useState<Record<string, string>>({});
  const [annotationsByPhotoId, setAnnotationsByPhotoId] = useState<Record<string, CorrectionAnnotations>>({});
  const [annotationDirtyByPhotoId, setAnnotationDirtyByPhotoId] = useState<Record<string, boolean>>({});
  const [annotationSavingId, setAnnotationSavingId] = useState<string | null>(null);
  const [annotationSavedId, setAnnotationSavedId] = useState<string | null>(null);
  const [annotationUnlockedByPhotoId, setAnnotationUnlockedByPhotoId] = useState<Record<string, boolean>>({});

  const [memoStatus, setMemoStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [memos, setMemos] = useState<Memo[]>([]);
  const [memoDraft, setMemoDraft] = useState("");
  const [memoDraftTouched, setMemoDraftTouched] = useState(false);
  const [memoPendingSave, setMemoPendingSave] = useState(false);
  const [memoSaving, setMemoSaving] = useState(false);
  const [memoSavedAt, setMemoSavedAt] = useState<number | null>(null);
  const memoSavePromiseRef = useRef<Promise<void> | null>(null);

  const [hintSuggestions, setHintSuggestions] = useState<string[]>([]);
  const [hintLoading, setHintLoading] = useState(true);
  const hintRequest = useRef<AbortController | null>(null);
  const hintRequestedRef = useRef<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [finalSavingId, setFinalSavingId] = useState<string | null>(null);
  const [exportUrls, setExportUrls] = useState<Partial<Record<"pptx" | "pdf", string>>>({});
  const [exportingFormat, setExportingFormat] = useState<"pptx" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftWrites = useRef(new Map<string, Promise<string>>());
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activePhoto = useMemo(
    () => photos.find((photo) => photo.id === activePhotoId) ?? photos[0] ?? null,
    [photos, activePhotoId],
  );
  const activePhotoIndex = useMemo(
    () => (activePhoto ? photos.findIndex((photo) => photo.id === activePhoto.id) : -1),
    [activePhoto, photos],
  );
  const initialStep = activePhoto ? deriveEditorStep(activePhoto) : "draft";
  const activeProgress = (activePhoto && progressByPhotoId[activePhoto.id]) ?? {
    current: initialStep, reached: initialStep,
  };
  const activeStep = activeProgress.current;

  const activeJpIntentDraft = activePhoto
    ? (jpIntentDraftByPhotoId[activePhoto.id] ?? activePhoto.jp_auto ?? "")
    : "";
  const activeFinalDraft = activePhoto
    ? (finalDraftByPhotoId[activePhoto.id] ?? activePhoto.final_fr ?? "")
    : "";
  const activeGeneratedFinal = activePhoto
    ? (generatedFinalByPhotoId[activePhoto.id] ?? activePhoto.final_fr ?? "")
    : "";
  const activeAnnotations = activePhoto
    ? (annotationsByPhotoId[activePhoto.id] ??
      normalizeCorrectionAnnotations(activePhoto.learning_highlights, activePhoto.final_fr ?? ""))
    : emptyCorrectionAnnotations("");
  const activeDiff = useMemo(
    () => activeStep === "final" && activePhoto
      ? computeReadOnlyDiff(activePhoto.draft_fr, activeFinalDraft)
      : null,
    [activeStep, activePhoto, activeFinalDraft],
  );
  const hasUnsavedFinal = (photo: EntryPhoto) =>
    (finalDraftByPhotoId[photo.id] ?? photo.final_fr) !== photo.final_fr;
  const sourceLocked = Boolean(activePhoto && !isDraftEditable(activePhoto.status));
  const reuseTranslation = sourceLocked || Boolean(activePhoto?.jp_auto);
  const finalReady = activePhoto && isExportReady(activePhoto);
  const resumeAnnotations = activePhoto && annotationUnlockedByPhotoId[activePhoto.id] && !hasUnsavedFinal(activePhoto);
  const pendingPhoto = photos.find((photo) =>
    !isExportReady(photo) || !annotationUnlockedByPhotoId[photo.id] || hasUnsavedFinal(photo),
  );
  const showExportCard = photos.length > 0 && !pendingPhoto;
  const canResumeSubmit = showExportCard && !Object.values(annotationDirtyByPhotoId).some(Boolean) && !memoPendingSave;
  const reachedStep = activeProgress.reached === "submit" && !canResumeSubmit && activeStep !== "submit"
    ? "annotations"
    : activeProgress.reached;
  const changingStep = busy || finalSavingId !== null || annotationSavingId !== null;
  const hasFinalText = photos.some((photo) => Boolean(photo.final_fr?.trim()));

  async function loadPhotos(signal?: AbortSignal) {
    const photosData = await apiFetch<{ photos: EntryPhoto[] }>(`/api/entries/${id}/photos`, { signal });
    if (signal?.aborted) return;
    const orderedPhotos = (photosData.photos ?? []).slice().sort((a, b) => a.position - b.position);
    setPhotosLoaded(true);
    setPhotos(orderedPhotos);
    draftWrites.current = new Map(orderedPhotos.map((photo) => [photo.id, Promise.resolve(photo.draft_fr)]));
    setActivePhotoId((current) =>
      current && orderedPhotos.some((photo) => photo.id === current)
        ? current
        : (orderedPhotos.find((photo) => !photo.final_fr)?.id ?? orderedPhotos[0]?.id ?? null),
    );
    setJpIntentDraftByPhotoId((current) => {
      const next = { ...current };
      orderedPhotos.forEach((photo) => {
        if (next[photo.id] === undefined) next[photo.id] = photo.jp_intent ?? photo.jp_auto ?? "";
      });
      return next;
    });
    setFinalDraftByPhotoId((current) => {
      const next = { ...current };
      orderedPhotos.forEach((photo) => {
        if (next[photo.id] === undefined) next[photo.id] = photo.final_fr ?? "";
      });
      return next;
    });
    setGeneratedFinalByPhotoId((current) => {
      const next = { ...current };
      orderedPhotos.forEach((photo) => {
        if (next[photo.id] === undefined) next[photo.id] = photo.final_fr ?? "";
      });
      return next;
    });
    setAnnotationsByPhotoId(
      Object.fromEntries(
        orderedPhotos.map((photo) => [
          photo.id,
          normalizeCorrectionAnnotations(photo.learning_highlights, photo.final_fr ?? ""),
        ]),
      ),
    );
    setAnnotationDirtyByPhotoId({});
    setAnnotationSavedId(null);
    setAnnotationUnlockedByPhotoId((current) => {
      const next = { ...current };
      orderedPhotos.forEach((photo) => {
        if (next[photo.id] === undefined) next[photo.id] = Boolean(photo.final_fr);
      });
      return next;
    });
  }

  async function loadEntry(signal?: AbortSignal) {
    const data = await apiFetch<Entry>(`/api/entries/${id}`, { signal });
    if (signal?.aborted) return;
    setTitleFailed(false);
    setEntry(data);
  }

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace("/login");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const onError = (err: Error) => { if (!signal.aborted) setError(err.message); };
    void loadEntry(signal).catch((err) => {
      if (signal.aborted) return;
      setTitleFailed(true);
      onError(err);
    });
    void loadPhotos(signal).catch(onError);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, router]);

  useEffect(() => {
    if (!getAccessToken() || memoStatus !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    void apiFetch<{ memos: Memo[] }>(`/api/entries/${id}/memos`, { signal })
      .then(({ memos }) => {
        if (signal.aborted) return;
        setMemos(memos);
        setMemoDraft(memos.find((memo) => memo.memo_type === "SELF_NOTE")?.content ?? "");
        setMemoStatus("ready");
      })
      .catch(() => { if (!signal.aborted) setMemoStatus("failed"); });
    return () => controller.abort();
  }, [id, memoStatus]);

  useEffect(() => {
    if (activeStep !== "draft" || busy || !activePhoto || !isDraftEditable(activePhoto.status) || !activePhoto.draft_fr.trim()) return;
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = setTimeout(() => void savePhotoDraft(activePhoto, true), 900);
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStep, busy, activePhoto?.id, activePhoto?.draft_fr, activePhoto?.status]);

  useEffect(() => {
    if (!memoDraftTouched || !memoPendingSave) return;
    const timer = setTimeout(() => void saveSelfNote(memoDraft), 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoDraft, memoDraftTouched, memoPendingSave]);

  useEffect(() => {
    if (!hasFinalText || hintRequestedRef.current === id) return;
    hintRequestedRef.current = id;
    void requestHints();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hasFinalText]);

  function setActiveStep(next: EditorStep) {
    if (!activePhoto) return;
    setProgressByPhotoId((current) => ({
      ...current,
      [activePhoto.id]: visitStep(current[activePhoto.id] ?? activeProgress, next),
    }));
  }

  function markStepEdited() {
    if (!activePhoto || activeStep === activeProgress.reached) return;
    setProgressByPhotoId((current) => ({
      ...current,
      [activePhoto.id]: editStep(activeProgress),
    }));
  }

  function goToPhoto(index: number) {
    const next = photos[index];
    if (next) setActivePhotoId(next.id);
  }

  async function updateEntryTitle(nextTitle: string) {
    if (!entry || !nextTitle.trim()) return;
    setError(null);
    try {
      const updated = await apiFetch<Entry>(`/api/entries/${id}`, {
        method: "PUT",
        body: JSON.stringify({ title_fr: nextTitle }),
      });
      setEntry(updated);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function savePhotoDraft(photo: EntryPhoto, silent = false) {
    if (!isDraftEditable(photo.status) || !photo.draft_fr.trim()) return false;
    // Blur, autosave and Next can overlap. Finish writes in order so a late
    // save cannot clear a newly generated translation.
    const previous = draftWrites.current.get(photo.id);
    const write = (async () => {
      const saved = await previous?.catch(() => undefined);
      if (saved === photo.draft_fr) return saved;
      if (silent) setDraftSaving(true);
      setError(null);
      const updated = await apiFetch<EntryPhoto>(`/api/entries/${id}/photos/${photo.id}`, {
        method: "PATCH",
        body: JSON.stringify({ draft_fr: photo.draft_fr, jp_auto: null }),
      });
      return updated.draft_fr;
    })();
    draftWrites.current.set(photo.id, write);
    try {
      await write;
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      if (draftWrites.current.get(photo.id) === write) setDraftSaving(false);
    }
  }

  async function generateJapanese() {
    if (!activePhoto?.draft_fr.trim() || !isDraftEditable(activePhoto.status)) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await savePhotoDraft(activePhoto);
      if (!saved) return;
      const updated = await apiFetch<EntryPhoto>(
        `/api/entries/${id}/photos/${activePhoto.id}/translate`,
        { method: "POST", body: "{}" },
      );
      setPhotos((current) =>
        current.map((photo) => (photo.id === updated.id ? { ...photo, ...updated } : photo)),
      );
      setJpIntentDraftByPhotoId((current) => ({
        ...current,
        [updated.id]: updated.jp_auto ?? "",
      }));
      setActiveStep("jp_edit");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmJapanese() {
    if (!activePhoto || !activeJpIntentDraft.trim()) return;
    if (finalReady) {
      setActiveStep("final");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<EntryPhoto>(
        `/api/entries/${id}/photos/${activePhoto.id}/lock_intent`,
        {
          method: "POST",
          body: JSON.stringify({ jp_intent: activeJpIntentDraft }),
        },
      );
      setPhotos((current) =>
        current.map((photo) => (photo.id === updated.id ? { ...photo, ...updated } : photo)),
      );
      setFinalDraftByPhotoId((current) => ({ ...current, [updated.id]: updated.final_fr ?? "" }));
      setGeneratedFinalByPhotoId((current) => ({ ...current, [updated.id]: updated.final_fr ?? "" }));
      setAnnotationsByPhotoId((current) => ({
        ...current,
        [updated.id]: emptyCorrectionAnnotations(updated.final_fr ?? ""),
      }));
      setAnnotationDirtyByPhotoId((current) => ({ ...current, [updated.id]: false }));
      setAnnotationUnlockedByPhotoId((current) => ({ ...current, [updated.id]: false }));
      setActiveStep("final");
      hintRequestedRef.current = entry?.id ?? id;
      void requestHints();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveFinalText() {
    if (!activePhoto || activePhoto.status === "EXPORTED" || !activeFinalDraft.trim()) return;
    setFinalSavingId(activePhoto.id);
    setError(null);
    try {
      const textChanged = activeFinalDraft !== (activePhoto.final_fr ?? "");
      const nextAnnotations = textChanged
        ? emptyCorrectionAnnotations(activeFinalDraft)
        : activeAnnotations;
      const updated = await apiFetch<EntryPhoto>(`/api/entries/${id}/photos/${activePhoto.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          final_fr: activeFinalDraft,
          learning_highlights: nextAnnotations,
        }),
      });
      setPhotos((current) =>
        current.map((photo) => (photo.id === updated.id ? { ...photo, ...updated } : photo)),
      );
      setAnnotationsByPhotoId((current) => ({
        ...current,
        [updated.id]: normalizeCorrectionAnnotations(
          updated.learning_highlights ?? nextAnnotations,
          updated.final_fr ?? "",
        ),
      }));
      setAnnotationDirtyByPhotoId((current) => ({ ...current, [updated.id]: false }));
      setAnnotationSavedId(null);
      setAnnotationUnlockedByPhotoId((current) => ({ ...current, [updated.id]: true }));
      setActiveStep("annotations");
      hintRequestedRef.current = entry?.id ?? id;
      void requestHints();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFinalSavingId(null);
    }
  }

  function updateAnnotations(photoId: string, next: CorrectionAnnotations) {
    markStepEdited();
    setAnnotationsByPhotoId((current) => ({ ...current, [photoId]: next }));
    setAnnotationDirtyByPhotoId((current) => ({ ...current, [photoId]: true }));
    setAnnotationSavedId(null);
  }

  async function saveAnnotationsForPhoto(photoId: string, silent = false) {
    const photo = photos.find((item) => item.id === photoId);
    if (!photo?.final_fr) return null;
    const annotations = annotationsByPhotoId[photoId] ??
      normalizeCorrectionAnnotations(photo.learning_highlights, photo.final_fr);
    if (!silent) setAnnotationSavingId(photoId);
    setError(null);
    try {
      const updated = await apiFetch<EntryPhoto>(`/api/entries/${id}/photos/${photoId}`, {
        method: "PATCH",
        body: JSON.stringify({ learning_highlights: annotations }),
      });
      setPhotos((current) =>
        current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
      );
      setAnnotationDirtyByPhotoId((current) => ({ ...current, [photoId]: false }));
      setAnnotationSavedId(photoId);
      return updated;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      if (!silent) setAnnotationSavingId(null);
    }
  }

  async function continueAfterAnnotations(photoId: string) {
    if (annotationDirtyByPhotoId[photoId]) {
      const saved = await saveAnnotationsForPhoto(photoId);
      if (!saved) return;
    }
    if (pendingPhoto) {
      setActivePhotoId(pendingPhoto.id);
      return;
    }
    setActiveStep("submit");
  }

  useEffect(() => () => hintRequest.current?.abort(), []);

  async function requestHints(refresh = false) {
    if (!refresh) setHintSuggestions([]);
    hintRequest.current?.abort();
    const controller = new AbortController();
    hintRequest.current = controller;
    const { signal } = controller;
    setHintLoading(true);
    setError(null);
    try {
      const result = await apiFetch<{ suggestions: string[] }>(`/api/entries/${id}/memos/auto`, { signal });
      if (!signal.aborted) setHintSuggestions(result.suggestions);
    } catch (err) {
      if (!signal.aborted) setError((err as Error).message);
    } finally {
      if (!signal.aborted) setHintLoading(false);
    }
  }

  async function saveSelfNote(content: string) {
    const run = (async () => {
      const trimmed = content.trim();
      const selfNote = memos.find((memo) => memo.memo_type === "SELF_NOTE");
      setMemoSaving(true);
      setError(null);
      try {
        if (!trimmed && selfNote) {
          await apiFetch(`/api/memos/${selfNote.id}`, { method: "DELETE", body: "{}" });
        } else if (trimmed && selfNote) {
          await apiFetch(`/api/memos/${selfNote.id}`, {
            method: "PATCH",
            body: JSON.stringify({ content: trimmed }),
          });
        } else if (trimmed) {
          await apiFetch(`/api/entries/${id}/memos`, {
            method: "POST",
            body: JSON.stringify({ memo_type: "SELF_NOTE", content: trimmed }),
          });
        }
        const memoData = await apiFetch<{ memos: Memo[] }>(`/api/entries/${id}/memos`);
        setMemos(memoData.memos);
        setMemoPendingSave(false);
        setMemoSavedAt(Date.now());
      } catch (err) {
        setError((err as Error).message);
        throw err;
      } finally {
        setMemoSaving(false);
      }
    })();
    memoSavePromiseRef.current = run;
    try {
      await run;
    } finally {
      if (memoSavePromiseRef.current === run) memoSavePromiseRef.current = null;
    }
  }

  async function exportFile(format: "pptx" | "pdf") {
    setBusy(true);
    setExportingFormat(format);
    setError(null);
    try {
      if (memoSavePromiseRef.current) await memoSavePromiseRef.current;
      else if (memoPendingSave) await saveSelfNote(memoDraft);
      const dirtyAnnotationIds = Object.entries(annotationDirtyByPhotoId)
        .filter(([, dirty]) => dirty)
        .map(([photoId]) => photoId);
      for (const photoId of dirtyAnnotationIds) {
        const saved = await saveAnnotationsForPhoto(photoId, true);
        if (!saved) return;
      }
      const result = await apiFetch<{ token: string }>(`/api/entries/${id}/export/${format}`, {
        method: "POST",
        body: JSON.stringify({ include_memos: true }),
      });
      setExportUrls((current) => ({
        ...current,
        [format]: `/api/exports/${result.token}/download`,
      }));
      await Promise.all([loadEntry(), loadPhotos()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setExportingFormat(null);
    }
  }

  const title = entry || titleFailed ? entry?.title_fr || "PHOTO-TEXTE" : null;
  if (!photosLoaded) {
    return error ? <p className="error" role="alert">{error}</p> : <EntryLoading title={title} />;
  }

  const japaneseText = sourceLocked ? (
    <p className="editor-comparison-text">{activeJpIntentDraft}</p>
  ) : activePhoto ? (
    <textarea
      aria-label={t("修正後の日本語文", "Japonais corrigé")}
      rows={8}
      value={activeJpIntentDraft}
      readOnly={busy}
      onChange={(event) => {
        const text = event.target.value;
        markStepEdited();
        setJpIntentDraftByPhotoId((current) => ({ ...current, [activePhoto.id]: text }));
      }}
    />
  ) : null;

  return (
    <div className="page-stack editor-page">
      <EntryProgress
        title={title}
        current={activeStep}
        onNavigate={setActiveStep}
        reached={reachedStep}
        busy={changingStep}
      />

      {activePhoto ? (
        <>
          {activeStep !== "submit" && photos.length > 1 ? <div className="editor-photo-toolbar" aria-label={t("写真の切り替え", "Navigation des photos")}>
            <Hint text={t("前の写真", "Photo précédente")}>
              <button
                type="button"
                className="btn-secondary editor-photo-arrow"
                onClick={() => goToPhoto(activePhotoIndex - 1)}
                disabled={changingStep || activePhotoIndex <= 0}
                aria-label={t("前の写真", "Photo précédente")}
              >
                <Icon name="chevron-left" />
              </button>
            </Hint>
            <div className="editor-photo-position">
              {activePhoto.photo_preview_url && (
                <DeferredPhoto entryId={activePhoto.entry_id} className="editor-active-thumb" src={activePhoto.photo_preview_url} alt="" />
              )}
              <strong>{t(`写真 ${activePhotoIndex + 1} / ${photos.length}`, `Photo ${activePhotoIndex + 1} / ${photos.length}`)}</strong>
            </div>
            <Hint text={t("次の写真", "Photo suivante")}>
              <button
                type="button"
                className="btn-secondary editor-photo-arrow"
                onClick={() => goToPhoto(activePhotoIndex + 1)}
                disabled={changingStep || activePhotoIndex >= photos.length - 1}
                aria-label={t("次の写真", "Photo suivante")}
              >
                <Icon name="chevron-right" />
              </button>
            </Hint>
          </div> : null}

          {activeStep === "draft" ? (
            <div className="editor-stage-grid">
              <section className="card editor-stage-card">
                <div className="editor-card-heading">
                  <h2>{t("写真", "Photo")}</h2>
                </div>
                <PhotoPreview
                  photo={activePhoto}
                  unavailableLabel={t("プレビューを取得できません", "Prévisualisation indisponible")}
                />
              </section>
              <section className="card editor-stage-card">
                <div className="editor-card-heading">
                  <h2>{t("タイトルとフランス語", "Titre et texte français")}</h2>
                  <span className="status-note draft-save-status" role="status">
                    {draftSaving ? t("保存中…", "Enregistrement…") : null}
                  </span>
                </div>
                <label>
                  {t("フランス語タイトル", "Titre en français")}
                  <input
                    value={entry?.title_fr ?? ""}
                    disabled={!entry}
                    readOnly={!entry || !isDraftEditable(entry.status)}
                    onChange={(event) => {
                      markStepEdited();
                      if (entry) setEntry({ ...entry, title_fr: event.target.value });
                    }}
                    onBlur={() => { if (entry && isDraftEditable(entry.status)) void updateEntryTitle(entry.title_fr); }}
                    maxLength={200}
                  />
                </label>
                <label>
                  {t(`写真 ${activePhoto.position} のフランス語テキスト`, `Texte français de la photo ${activePhoto.position}`)}
                  <textarea
                    rows={10}
                    value={activePhoto.draft_fr}
                    onChange={(event) => {
                      const value = event.target.value;
                      markStepEdited();
                      setPhotos((current) =>
                        current.map((photo) =>
                          photo.id === activePhoto.id ? { ...photo, draft_fr: value, jp_auto: null } : photo,
                        ),
                      );
                    }}
                    onBlur={() => void savePhotoDraft(activePhoto, true)}
                    disabled={!isDraftEditable(activePhoto.status) || busy}
                    maxLength={8000}
                  />
                </label>
                {!isDraftEditable(activePhoto.status) ? (
                  <p className="field-meta editor-field-note">
                    {t("日本語確定後のため、元のフランス語は読み取り専用です。", "Le français source est en lecture seule après validation du japonais.")}
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={() => reuseTranslation ? setActiveStep("jp_edit") : void generateJapanese()}
                  disabled={busy || !activePhoto.draft_fr.trim()}
                >
                  {reuseTranslation
                    ? t("日本語へ", "Voir le japonais")
                    : busy ? t("日本語を生成中…", "Génération du japonais…") : t("日本語を生成", "Générer le japonais")}
                  <Icon name="arrow-right" />
                </button>
              </section>
            </div>
          ) : null}

          {activeStep === "jp_edit" ? (
            <div className="editor-stage-grid">
              <section className="card editor-stage-card">
                <div className="editor-card-heading">
                  <h2>{t("写真とフランス語", "Photo et français")}</h2>
                </div>
                <PhotoPreview
                  photo={activePhoto}
                  unavailableLabel={t("プレビューを取得できません", "Prévisualisation indisponible")}
                />
                <p className="editor-source-text">{activePhoto.draft_fr}</p>
              </section>
              <section className="card editor-stage-card">
                <div className="editor-card-heading">
                  <h2>{sourceLocked ? t("確定した日本語文", "Japonais validé") : t("日本語文を修正", "Corriger le texte japonais")}</h2>
                </div>
                {japaneseText}
                <div className="editor-card-actions">
                  {!sourceLocked && activeJpIntentDraft !== activePhoto.jp_auto && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        markStepEdited();
                        setJpIntentDraftByPhotoId((current) => ({
                          ...current,
                          [activePhoto.id]: activePhoto.jp_auto ?? "",
                        }));
                      }}
                    >
                      <Icon name="undo" />
                      {t("最初の訳に戻す", "Rétablir la traduction")}
                    </button>
                  )}
                  <button type="button" onClick={() => setActiveStep("jp_confirm")} disabled={!activeJpIntentDraft.trim()}>
                    {t("修正内容を確認", "Vérifier les corrections")}
                    <Icon name="arrow-right" />
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {activeStep === "jp_confirm" ? (
            <div className="editor-stage-grid">
              <section className="card editor-stage-card editor-compare-source">
                <div className="editor-card-heading">
                  <h2>{t("翻訳された日本語文", "Traduction japonaise")}</h2>
                </div>
                <p className="editor-comparison-text">{activePhoto.jp_auto}</p>
              </section>
              <section className="card editor-stage-card editor-compare-result">
                <div className="editor-card-heading">
                  <h2>{sourceLocked ? t("確定した日本語文", "Japonais validé") : t("修正後の日本語文", "Japonais corrigé")}</h2>
                </div>
                {japaneseText}
                <div className="editor-card-actions">
                  <button type="button" onClick={() => void confirmJapanese()} disabled={busy || !activeJpIntentDraft.trim()}>
                    {finalReady ? t("最終文へ", "Voir le texte final")
                      : busy ? t("最終文を生成中…", "Génération du texte final…") : t("日本語文を確定", "Valider le texte japonais")}
                    <Icon name="arrow-right" />
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {activeStep === "final" && activeDiff ? (
            <div className="editor-final-stage">
              <EntryDiffComparison
                key={activePhoto.id}
                diff={activeDiff}
                saving={finalSavingId === activePhoto.id}
                onChange={activePhoto.status === "EXPORTED" ? undefined : (value) => {
                  markStepEdited();
                  setFinalDraftByPhotoId((current) => ({ ...current, [activePhoto.id]: value }));
                }}
              />
              {activePhoto.status === "EXPORTED" ? (
                <p className="field-meta">{t("出力済みのため編集できません。", "Texte en lecture seule après export.")}</p>
              ) : hasUnsavedFinal(activePhoto) && (activeAnnotations.highlights.length > 0 || activeAnnotations.knownRanges.length > 0) ? (
                <p className="field-meta" role="status">
                  {t("保存すると、この写真のハイライトと囲みが消えます。", "Enregistrer effacera les annotations de cette photo.")}
                </p>
              ) : null}
              <div className="editor-final-actions">
                {activePhoto.status !== "EXPORTED" && activeFinalDraft !== activeGeneratedFinal && (
                  <Hint text={t("元に戻す", "Rétablir la version générée")}>
                    <button
                      type="button"
                      className="editor-undo"
                      onClick={() => {
                        markStepEdited();
                        setFinalDraftByPhotoId((current) => ({ ...current, [activePhoto.id]: activeGeneratedFinal }));
                      }}
                      disabled={finalSavingId !== null}
                      aria-label={t("元に戻す", "Rétablir la version générée")}
                    >
                      <Icon name="undo" />
                      <span>{t("元に戻す", "Rétablir")}</span>
                    </button>
                  </Hint>
                )}
                <button
                  type="button"
                  onClick={() => resumeAnnotations ? setActiveStep("annotations") : void saveFinalText()}
                  disabled={finalSavingId !== null || !activeFinalDraft.trim()}
                >
                  {resumeAnnotations ? t("ハイライトへ", "Annoter")
                    : finalSavingId === activePhoto.id ? t("保存中…", "Enregistrement…") : t("保存して次へ", "Enregistrer")}
                  <Icon name="arrow-right" />
                </button>
              </div>
            </div>
          ) : null}

          {activeStep === "annotations" && activePhoto.final_fr ? (
            <div className="editor-annotation-stage">
              <div className="editor-card-heading editor-annotation-stage-heading">
                <div>
                  <h2>{t("訂正ハイライト", "Repérage des corrections")}</h2>
                </div>
              </div>
              <CorrectionAnnotationEditor
                text={activePhoto.final_fr}
                value={activeAnnotations}
                dirty={Boolean(annotationDirtyByPhotoId[activePhoto.id])}
                saving={annotationSavingId === activePhoto.id}
                saved={annotationSavedId === activePhoto.id}
                onChange={(next) => updateAnnotations(activePhoto.id, next)}
                onSave={() => void saveAnnotationsForPhoto(activePhoto.id)}
              />

              <div className="editor-support-grid">
                <section className="card editor-hints-card">
                  <div className="editor-card-heading">
                    <h2>{t("ヒント", "Conseils")}</h2>
                    <span className="status-note">AI</span>
                    <Hint text={t("ヒントを再生成", "Regénérer les conseils")}>
                      <button type="button" className="icon-button" onClick={() => void requestHints(true)} disabled={hintLoading} aria-label={t("ヒントを再生成", "Regénérer les conseils")}>
                        <Icon name="refresh" />
                      </button>
                    </Hint>
                  </div>
                  {hintLoading && !hintSuggestions.length ? (
                    <Loading layout="text" label={t("ヒントを生成中…", "Génération des conseils…")} />
                  ) : hintSuggestions.length ? (
                    <ul className="editor-hint-list">
                      {hintSuggestions.map((hint, index) => <li key={`${index}-${hint}`}>{hint}</li>)}
                    </ul>
                  ) : (
                    <p className="timeline-detail">{t("ヒントはまだありません。", "Aucun conseil pour le moment.")}</p>
                  )}
                </section>

                <section className="card editor-notes-card">
                  <div className="editor-card-heading">
                    <h2>{t("メモ", "Notes")}</h2>
                  </div>
                  {memoStatus === "loading" && <Loading layout="text" label={t("メモを読み込み中", "Chargement des notes")} />}
                  {memoStatus === "failed" && (
                    <div className="entry-diff-error" role="alert">
                      {t("メモを読み込めませんでした。", "Notes indisponibles.")}
                      <button type="button" onClick={() => setMemoStatus("loading")}>{t("再試行", "Réessayer")}</button>
                    </div>
                  )}
                  {memoStatus === "ready" && <textarea
                    aria-label={t("メモ", "Notes")}
                    rows={8}
                    value={memoDraft}
                    onChange={(event) => {
                      markStepEdited();
                      setMemoDraft(event.target.value);
                      setMemoDraftTouched(true);
                      setMemoPendingSave(true);
                    }}
                    placeholder={t("気づいたことを自分の言葉で", "Vos remarques, avec vos mots")}
                  />}
                  <p className="field-meta">{t("提出ファイルに含まれます。", "Incluses dans les fichiers à remettre.")}</p>
                  <div className="editor-card-actions">
                    <button type="button" onClick={() => void saveSelfNote(memoDraft)} disabled={memoSaving || !memoPendingSave}>
                      <Icon name="check" />
                      {memoSaving ? t("保存中…", "Enregistrement…") : t("保存", "Enregistrer")}
                    </button>
                    {!memoSaving && !memoPendingSave && memoSavedAt ? <span className="status-note" role="status">{t("保存済み", "Enregistré")}</span> : null}
                  </div>
                </section>
              </div>

              <div className="editor-stage-next-row">
                <button
                  type="button"
                  onClick={() => void continueAfterAnnotations(activePhoto.id)}
                  disabled={changingStep}
                >
                  {pendingPhoto
                    ? t(`写真 ${pendingPhoto.position} へ進む`, `Passer à la photo ${pendingPhoto.position}`)
                    : annotationDirtyByPhotoId[activePhoto.id]
                      ? t("保存して提出へ", "Enregistrer et continuer")
                      : t("提出へ進む", "Passer à la remise")}
                  <Icon name="arrow-right" />
                </button>
              </div>
            </div>
          ) : null}

          {activeStep === "submit" && showExportCard ? (
            <div className="editor-submit-stage">
              <div className="editor-card-heading editor-annotation-stage-heading">
                <div>
                  <h2>{t("提出", "Remise")}</h2>
                </div>
              </div>

              <section className="card editor-export-card">
                <div className="editor-export-formats">
                  <div className="editor-export-format">
                    <strong>PPTX</strong>
                    <button type="button" onClick={() => void exportFile("pptx")} disabled={busy || !showExportCard} aria-label={t("PPTXを生成", "Générer le PPTX")}>
                      <Icon name="download" />
                      {exportingFormat === "pptx" ? t("生成中…", "Génération…") : t("作成", "Générer")}
                    </button>
                    {exportUrls.pptx ? <a href={exportUrls.pptx} aria-label={t("PPTXをダウンロード", "Télécharger le PPTX")}>{t("ダウンロード", "Télécharger")}</a> : null}
                  </div>
                  <div className="editor-export-format">
                    <strong>PDF</strong>
                    <button type="button" onClick={() => void exportFile("pdf")} disabled={busy || !showExportCard} aria-label={t("PDFを生成", "Générer le PDF")}>
                      <Icon name="download" />
                      {exportingFormat === "pdf" ? t("生成中…", "Génération…") : t("作成", "Générer")}
                    </button>
                    {exportUrls.pdf ? <a href={exportUrls.pdf} aria-label={t("PDFをダウンロード", "Télécharger le PDF")}>{t("ダウンロード", "Télécharger")}</a> : null}
                  </div>
                </div>
              </section>
            </div>
          ) : null}
        </>
      ) : (
        <div className="card">{t("写真がありません。", "Aucune photo.")}</div>
      )}

      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
