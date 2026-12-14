"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { Icon } from "@/components/Icon";
import { useLanguage } from "@/components/LanguageProvider";
import { steps, stepIndex, type EditorStep } from "@/lib/entries/editor-progress";

type Props = {
  title: string | null;
  current: EditorStep | null;
  onNavigate?: (step: EditorStep) => void;
  reached?: EditorStep;
  busy?: boolean;
};

export function EntryProgress({ title, current, onNavigate, reached, busy }: Props) {
  const { language } = useLanguage();
  const t = (ja: string, fr: string) => (language === "fr" ? fr : ja);
  const index = current === null ? -1 : stepIndex(current);
  const previous = steps[index - 1];
  const reachedIndex = reached ? stepIndex(reached) : index;
  const resume = reachedIndex > index ? steps[reachedIndex] : null;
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
        {previous && onNavigate ? (
          <button type="button" onClick={() => onNavigate(previous.key)} disabled={busy}>
            <Icon name="arrow-left" />
            <span className="progress-label">{t(`${previous.ja}に戻る`, `Retour · ${previous.fr}`)}</span>
            <span className="progress-label-short">{t(`${previous.ja}に戻る`, `Retour · ${previous.shortFr}`)}</span>
          </button>
        ) : null}
        <Link href="/" aria-label={t("一覧", "Entrées")}>
          <Icon name={previous ? "entries" : "arrow-left"} />
          <span>{t("一覧", "Entrées")}</span>
        </Link>
        {resume && onNavigate && (
          <button type="button" onClick={() => onNavigate(resume.key)} disabled={busy}>
            <span className="progress-label">{t(`${resume.ja}に戻る`, `Reprendre · ${resume.fr}`)}</span>
            <span className="progress-label-short">{t(`${resume.ja}に戻る`, resume.shortFr)}</span>
            <Icon name="arrow-right" />
          </button>
        )}
      </div>
      <h1>{title === null ? <span className="skeleton entry-title-loading" aria-hidden="true" /> : title}</h1>
      <ol ref={progress} className="entry-progress" aria-label={t("作成の進み具合", "Étapes de création")}>
        {steps.map((step, position) => {
          const active = position === index;
          const visited = !active && position <= reachedIndex;
          const name = step[language];
          const shortName = t(step.ja, step.shortFr);
          const marker = (
            <>
              <span className="progress-marker" aria-hidden="true">
                {visited ? (
                  <Icon name={position === reachedIndex ? "arrow-right" : "check"} width="16" height="16" />
                ) : position + 1}
              </span>
              <span className="progress-label">{name}</span>
              <span className="progress-label-short">{shortName}</span>
            </>
          );
          return (
            <li
              key={step.key}
              className={visited ? "is-complete" : undefined}
              aria-current={active ? "step" : undefined}
              aria-label={active ? t(`${position + 1} / ${steps.length}　${name}`, `Étape ${position + 1} sur ${steps.length}, ${name}`) : undefined}
              tabIndex={active ? -1 : undefined}
            >
              {visited && onNavigate ? (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t(`${name}に戻る`, `Revenir à l’étape ${name}`)}
                  onClick={() => onNavigate(step.key)}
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
