import { describe, expect, it } from "vitest";
import { editStep, stepIndex, steps, visitStep, type PhotoProgress } from "@/lib/entries/editor-progress";

describe("photo editor navigation", () => {
  it("requires each new step in order", () => {
    let progress: PhotoProgress = { current: "draft", reached: "draft" };
    for (const [index, step] of steps.entries()) {
      for (const future of steps.slice(index + 2)) {
        expect(visitStep(progress, future.key)).toEqual(progress);
      }
      const next = steps[index + 1];
      if (next) {
        progress = visitStep(progress, next.key);
        expect(progress).toEqual({ current: next.key, reached: next.key });
      }
    }
  });

  it.each(steps.slice(1))("can revisit every step through $key without losing progress", ({ key }) => {
    const start = { current: key, reached: key };
    const draft = visitStep(start, "draft");
    expect(draft).toEqual({ current: "draft", reached: key });
    for (const step of steps.slice(0, stepIndex(key) + 1)) {
      const revisited = visitStep(draft, step.key);
      expect(revisited).toEqual({ current: step.key, reached: key });
      expect(visitStep(revisited, key)).toEqual(start);
    }
  });

  it("drops later shortcuts on edit and still allows returning to the edited step", () => {
    const submitted: PhotoProgress = { current: "submit", reached: "submit" };
    const edited = editStep(visitStep(submitted, "final"));
    expect(edited).toEqual({ current: "final", reached: "final" });
    const first = visitStep(edited, "draft");
    expect(visitStep(first, "submit")).toEqual(first);
    expect(visitStep(first, "annotations")).toEqual(first);
    expect(visitStep(first, "final")).toEqual(edited);
    expect(editStep(first)).toEqual({ current: "draft", reached: "draft" });
  });
});
