import type { ExcipientAssessment, Project } from "@gap/process-model";
import type { ExcipientOpenItem } from "./excipient-analysis";
import type { ExcipientQuestion } from "./excipient-interview";

/*
 * Pure rules of the excipient assessment screens: how a fact reads in a table cell (an unknown stays visible as "TBD"), the key of the
 * question for a fact, and the link from an open item to its question. Pure rule, kept out of the UI so it can be tested without React.
 * Nothing here changes the assessment.
 */

/** What a fact shows in a table cell or on the line page: an unknown stays visible as "TBD". */
export function factCell(q: ExcipientQuestion | undefined): { icon: string; text: string; open: boolean } {
  if (!q) return { icon: "–", text: "Not asked", open: false };
  switch (q.state) {
    case "answered":
    case "same_as_sending":
      return { icon: "✓", text: q.current ?? "Answered", open: false };
    case "not_applicable":
      return { icon: "–", text: q.reason ? `Not applicable (${q.reason})` : "Not applicable", open: false };
    case "tbd":
      return { icon: "◐", text: "TBD (to be decided)", open: true };
    default:
      return { icon: "○", text: "TBD", open: true };
  }
}

/** The key of the question for a fact (the same as deriveExcipientQuestions makes). */
export const factQuestionKey = (lineId: string, factKey: string, side?: string): string => `${lineId}/fact:${factKey}${side ? `.${side}` : ""}`;

/** The question an open item points to, or undefined when it is not about a fact (a comparison row, a line without a document). */
export function excipientOpenItemQuestionKey(o: ExcipientOpenItem): string | undefined {
  return o.factKey ? factQuestionKey(o.lineId, o.factKey, o.side) : undefined;
}

export const assessmentOf = (project: Project, id: string | null): ExcipientAssessment | undefined => (id ? project.excipients?.assessments.find((a) => a.id === id) : undefined);
