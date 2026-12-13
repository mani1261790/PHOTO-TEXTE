"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { Icon } from "@/components/Icon";
import { useLanguage } from "@/components/LanguageProvider";

const steps = [
  { key: "draft", ja: "下書き", fr: "Brouillon", shortFr: "Texte" },
  { key: "jp_edit", ja: "日本語", fr: "Japonais", shortFr: "JP" },
  { key: "jp_confirm", ja: "確認", fr: "Validation", shortFr: "Valider" },
  { key: "final", ja: "最終文", fr: "Texte final", shortFr: "Final" },
  { key: "annotations", ja: "ハイライト", fr: "Annotations", shortFr: "Notes" },
  { key: "submit", ja: "提出", fr: "Remise", shortFr: "Remise" },
] as const;

export type EditorStep = (typeof steps)[number]["key"];

type Props = {
  title: string;
  current: EditorStep;
  onBack?: (step: EditorStep) => void;
  busy?: boolean;
};

export function EntryProgress({ title, current, onBack, busy }: Props) {
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === "fr" ? fr : ja);
  const index = steps.findIndex((step) => step.key === current);
  const previous = steps[index - 1];
  const progress = useRef<HTMLOListElement>(null);
  const lastStep = useRef(current);

  useEffect(() => {
    if (lastStep.current === current) return;
    lastStep.current = current;
    progress.current?.querySelector<HTMLElement>('[aria-current="step"]')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [current]);

  return (
    <header className="editor-workspace-header">
      <div className="entry-navigation">
        {previous && onBack ? (
          <button type="button" onClick={() => onBack(previous.key)} disabled={busy}>
            <Icon name="arrow-left" />
            <span className="progress-label">{t(`${previous.ja}に戻る`, `Retour · ${previous.fr}`)}</span>
            <span className="progress-label-short">{t(`${previous.ja}に戻る`, `Retour · ${previous.shortFr}`)}</span>
          </button>
        ) : null}
        <Link href="/">
          <Icon name={previous ? "entries" : "arrow-left"} />
          {t("一覧", "Entrées")}
        </Link>
      </div>
      <h1>{title}</h1>
      <ol ref={progress} className="entry-progress" aria-label={t("作成の進み具合", "Étapes de création")}>
        {steps.map((step, position) => {
          const past = position < index;
          const active = position === index;
          const name = step[language];
          const shortName = t(step.ja, step.shortFr);
          const marker = (
            <>
              <span className="progress-marker" aria-hidden="true">
                {past ? <Icon name="check" width="16" height="16" /> : position + 1}
              </span>
              <span className="progress-label">{name}</span>
              <span className="progress-label-short">{shortName}</span>
            </>
          );
          return (
            <li
              key={step.key}
              className={past ? "is-complete" : undefined}
              aria-current={active ? "step" : undefined}
              aria-label={active ? t(`${position + 1} / ${steps.length}　${name}`, `Étape ${position + 1} sur ${steps.length}, ${name}`) : undefined}
              tabIndex={active ? -1 : undefined}
            >
              {past && onBack ? (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t(`${name}に戻る`, `Revenir à l’étape ${name}`)}
                  onClick={() => onBack(step.key)}
                >
                  {marker}
                </button>
              ) : marker}
            </li>
          );
        })}
      </ol>
    </header>
  );
}
