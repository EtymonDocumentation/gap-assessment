import type { Side } from "./entry";

/** Interview log record. The entries it wrote carry its sourceId. */
export interface AnswerRecord {
  id: string;
  questionId: string;
  side: Side | "shared";
  /** "value" | "tbd" | "same_as_source" | "not_applicable" | "composite" ("unknown" in answers recorded before schema 1.9.0) */
  kind: string;
  raw: unknown;
  sourceId: string;
  by: string;
  at: string;
  /**
   * Set (schema 1.26.0) when the answer was applied from a saved answer set instead of typed in. A later hand-typed answer
   * for the same question is a new record without this field, so the note on the question goes away by itself while the
   * older record (and the change log) keep the history.
   */
  fromSavedSet?: SavedSetRef;
}

/** Where an applied answer came from: the saved answer set's name and the day it was saved. Names are free text and not unique. */
export interface SavedSetRef {
  name: string;
  /** ISO timestamp the set was saved. */
  savedAt: string;
}

export type GapStatus = "open" | "in_progress" | "closed" | "accepted_no_action";
export type Severity = "high" | "medium" | "low" | "none";

export interface GapOverlay {
  gapKey: string;
  severityOverride?: { value: Severity; justification: string; by: string; at: string };
  owner?: string;
  status: GapStatus;
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface ChangeEvent {
  at: string;
  by: string;
  action: string;
  path?: string;
  detail?: string;
  before?: unknown;
  after?: unknown;
}

export interface SectionConfirmation {
  sectionId: string;
  side: Side | "shared" | "both";
  by: string;
  at: string;
}

/** The document the interview is currently citing, and which side(s) it applies to. */
export interface AnsweringFrom {
  sourceId: string;
  sides: "source" | "target" | "both";
  section?: string;
  page?: string;
}
