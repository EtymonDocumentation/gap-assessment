export type Side = "source" | "target";

/** Every attribute value lives in an Entry; there are no bare values in the model. */
export type EntryStatus =
  /** A value exists and is supported by at least one live source. */
  | "established"
  /**
   * To be decided (schema 1.7.0): the one "not known yet" answer. Becomes an open information item. Every detail is
   * optional: with none it is exactly what the retired "Unknown" answer was (schema 1.9.0 converts those); someone may also
   * name an owner and a due date, and record a best guess. The best guess is NOT a value (see Entry.tbd); it only drives a
   * provisional comparison.
   */
  | "tbd"
  /** The user stated the attribute does not apply (justification required). */
  | "not_applicable"
  /** Nothing has been recorded, or the supporting source was removed. */
  | "not_established";

/**
 * A status as it may appear in OLD records (change-log history, answers). "unknown" was retired in schema 1.9.0; history is
 * never rewritten (GMP: a record stays as it was written), so only code that renders old records still reads this word.
 */
export type RecordedStatus = EntryStatus | "unknown";

export interface Quantity {
  value: number;
  unit: string;
}

/** Inclusive range. A missing bound means the range is open on that side. */
export interface Range {
  min?: Quantity;
  max?: Quantity;
}

export type EntryValue = string | number | boolean | string[] | Quantity | Range;

/** What is known about a TBD entry. Every field is optional and none is ever pre-filled. */
export interface TbdInfo {
  /** Same shape as the question's value. Drives the comparison, which labels the result provisional. Never counts as established. */
  bestGuess?: EntryValue;
  /** Free text. Not an authenticated identity. */
  owner?: string;
  /** Calendar date, YYYY-MM-DD. Overdue is judged against the viewer's local date, never stored. */
  due?: string;
  note?: string;
}

/** Where inside a cited document a value is found (added in schema 1.7.0). Both parts are optional free text. */
export interface SourceLocation {
  section?: string;
  page?: string;
}

export interface Verification {
  by: string;
  /** Free text, as typed in the verifier dialog. Not an authenticated identity. */
  role?: string;
  at: string;
  /** Fingerprint of the resolved status and value at the time of verification. */
  fingerprint: string;
  /** Resolved status at the time of verification (lets a withdrawal say whether the value or the status changed). */
  status?: EntryStatus;
  /** True when the entry was "same as source" at the time of verification. */
  sameAsSource?: boolean;
  /** True when the verifier is the same person as the one who recorded the entry (four-eyes override). */
  selfVerification?: boolean;
}

export interface Entry<T extends EntryValue = EntryValue> {
  id: string;
  /** Full reference, e.g. "source.uo.aseptic_filling.equip.filler.operatingPrinciple" or "scope.modality". */
  path: string;
  status: EntryStatus;
  /** Present only when status is "established" and sameAsSource is not set. */
  value?: T;
  /** Target only: the user asserted the target equals the source. Resolves live to the source entry. */
  sameAsSource?: boolean;
  /** Required when status is "not_applicable". */
  justification?: string;
  /** Present exactly when status is "tbd". */
  tbd?: TbdInfo;
  /** Optional place inside a cited document, keyed by source id (added in schema 1.7.0). Only for ids in sourceIds. */
  sourceLocations?: Record<string, SourceLocation>;
  /** Sources supporting this entry. An established entry with no sources reverts to not_established. */
  sourceIds: string[];
  recordedBy: string;
  recordedAt: string;
  revision: number;
  /** Verification is valid only while its fingerprint matches the current resolved value. */
  verification?: Verification;
}
