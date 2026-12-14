import { excipientClasses, excipientWording } from "@gap/content";
import { deriveExcipientQuestions, type ExcipientOpenItem, type ExcipientQuestion } from "@gap/engine";
import type { ExcipientAssessment } from "@gap/process-model";
import { useMemo } from "react";
import type { CardStatus } from "./pages/shared/InterviewCardBase";
import { useStore } from "./store";

/*
 * The UI side of the excipient assessment screens: the tab addresses and labels, the hook that derives the questions, how a question reads
 * as an icon plus words, and the per-viewer storage. The rules (fact cell, question key of a fact, assessment lookup) are in @gap/engine
 * (excipient-ui). Nothing here changes the assessment.
 */

export const EXCIPIENT_PATH = "/excipient";

export type ExcipientTab = "excipients" | "questions" | "specs" | "open" | "document";
export const EXCIPIENT_TAB_LABEL: Record<ExcipientTab, string> = { excipients: "1. Excipients", questions: "2. Questions", specs: "3. Specifications", open: "4. Open items", document: "5. Document" };
export const EXCIPIENT_TABS = Object.keys(EXCIPIENT_TAB_LABEL) as ExcipientTab[];

/** The said-once sentence of an assessment with no excipient yet (the spec's wording; the Questions tab and the list use it too). */
export const EXCIPIENT_EMPTY_TEXT = "Add the excipients of your product and answer a few questions. Anything you don't know stays open.";

/** The questions of one assessment, derived again whenever the project changes (nothing is stored). */
export function useExcipientQuestions(a: ExcipientAssessment): ExcipientQuestion[] {
  const project = useStore((s) => s.project)!;
  return useMemo(() => deriveExcipientQuestions(project, a.id, { wording: excipientWording, classes: excipientClasses }), [project, a]);
}

/** The same words as the other interviews' cards (M12), so the status reads the same everywhere. A symbol plus the words: never colour alone. */
export function questionStatus(q: Pick<ExcipientQuestion, "state">): CardStatus {
  switch (q.state) {
    case "answered":
      return { icon: "✓", text: "Answered", tone: "done" };
    case "same_as_sending":
      return { icon: "✓", text: "Same as the sending site", tone: "done" };
    case "not_applicable":
      return { icon: "–", text: "Not applicable", tone: "done" };
    case "tbd":
      return { icon: "◐", text: "TBD (to be decided)", tone: "open" };
    default:
      return { icon: "○", text: "Not answered yet", tone: "open" };
  }
}

export const KIND_TEXT: Record<ExcipientOpenItem["kind"], string> = {
  not_established: "No value yet",
  tbd: "TBD",
  not_compared: "Not compared yet",
  no_sources: "No document cited",
};

/** The class of a line in words: the listed class's label, the person's own words, or nothing yet. */
export function classText(line: { classKey?: string | undefined; classLabel?: string | undefined }): string | undefined {
  if (line.classKey) return excipientClasses.classes.find((c) => c.key === line.classKey)?.label ?? line.classKey;
  return line.classLabel;
}

/** "Excipient assessment" is the name in the menu, the header and the document. */
export const EXCIPIENT_NAME = "Excipient assessment";

// ------------------------------------------------------------------ browser storage (a per-viewer convenience)

const LAST = "gap-excipient-interview-last";
const where = (projectId: string, assessmentId: string) => `${LAST}:${projectId}:${assessmentId}`;

/** The key of the question last looked at, so "Continue where you left off" can return to it. Nothing when storage is blocked. */
export function readLastQuestion(projectId: string, assessmentId: string): string | undefined {
  try {
    return window.localStorage.getItem(where(projectId, assessmentId)) ?? undefined;
  } catch {
    return undefined;
  }
}
export function writeLastQuestion(projectId: string, assessmentId: string, key: string): void {
  try {
    window.localStorage.setItem(where(projectId, assessmentId), key);
  } catch {
    // Storage is blocked or full: the page works without it.
  }
}
