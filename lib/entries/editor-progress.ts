export const steps = [
  { key: "draft", ja: "下書き", fr: "Brouillon", shortFr: "Texte" },
  { key: "jp_edit", ja: "日本語", fr: "Japonais", shortFr: "JP" },
  { key: "jp_confirm", ja: "確認", fr: "Validation", shortFr: "Valider" },
  { key: "final", ja: "最終文", fr: "Texte final", shortFr: "Final" },
  { key: "annotations", ja: "ハイライト", fr: "Annotations", shortFr: "Notes" },
  { key: "submit", ja: "提出", fr: "Remise", shortFr: "Remise" },
] as const;

export type EditorStep = (typeof steps)[number]["key"];

export type PhotoProgress = { current: EditorStep; reached: EditorStep };

export function stepIndex(key: EditorStep) {
  return steps.findIndex((step) => step.key === key);
}

export function visitStep(progress: PhotoProgress, next: EditorStep): PhotoProgress {
  if (stepIndex(next) <= stepIndex(progress.reached)) {
    return { current: next, reached: progress.reached };
  }
  if (stepIndex(next) !== stepIndex(progress.current) + 1) return progress;
  return { current: next, reached: next };
}

// A change invalidates later steps, but the edited step itself is still revisitable.
export function editStep(progress: PhotoProgress): PhotoProgress {
  return { current: progress.current, reached: progress.current };
}
