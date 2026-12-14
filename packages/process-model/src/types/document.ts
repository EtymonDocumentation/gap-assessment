import type { ExportFormat } from "../export-formats";

/**
 * Revisions and reviewer comments were removed from the tool in schema 1.10.0 (formal review, versioning and approval belong
 * in the company's document system, the system of record; a second set here would create conflicting records). The types
 * stay only to describe the records an older file may still hold in `document.archivedReview`.
 */
export type RevisionStatus = "draft" | "issued_for_review";

/** Which template produced an output. */
export interface TemplateRecord {
  mode: "builtin" | "their_look" | "mapped" | "tags";
  /** "Built-in default" or the name the user gave the template in the library. */
  name: string;
  /** Built-in: the built-in template version. Library template: the version string the user entered. */
  version: string;
  /** Hex SHA-256 of the original uploaded file. Absent for the built-in template. */
  sha256?: string;
  fileName?: string;
}

/** One issued revision of the generated document (archived since schema 1.10.0). */
export interface DocumentRevision {
  number: number;
  status: RevisionStatus;
  /** Required: what changed, or why the revision was issued. */
  summary: string;
  /** Free text name and role, as typed. Not an authenticated identity. */
  by: string;
  role?: string;
  at: string;
  /** Fingerprint of the document content when the revision was issued (see documentFingerprint in the engine). */
  fingerprint: string;
  /** Template chosen on the Document page at that time, if any. */
  template?: TemplateRecord;
  /** How many TBD values the document listed when the revision was issued (added in schema 1.7.0). */
  tbdCount?: number;
}

export interface ReviewCommentReply {
  kind: "reply" | "resolution" | "reopen";
  by: string;
  role?: string;
  at: string;
  text: string;
}

/** A reviewer comment on a document section, optionally on one gap row in it (archived since schema 1.10.0). */
export interface ReviewComment {
  /** 1, 2, 3 ... shown as "C-001". Never reused. */
  seq: number;
  /** sectionId is a document section id; gapKey is the stable Gap.key, not the display ID. */
  anchor: { sectionId: string; gapKey?: string };
  by: string;
  role?: string;
  at: string;
  text: string;
  status: "open" | "resolved";
  replies: ReviewCommentReply[];
}

/** A record that the document was downloaded. Exports are not changes, so they have no change-log entry. */
export interface DocumentExport {
  at: string;
  by?: string;
  /** The gap assessment document formats, and the three TRD seed outputs (kind "trd-*": see the TRD seed page). */
  format: ExportFormat;
  /** Markdown and HTML always use mode "builtin". */
  template: TemplateRecord;
  /** Latest issued revision number at export time. */
  revision?: number;
  fingerprint: string;
  /** Only on records made before schema 1.10.0 (revisions existed then). */
  changedSinceRevision?: boolean;
  /**
   * True when the document content differs from the previous download of this project; absent on the first download and on
   * records made before schema 1.10.0. This replaced "changed since revision": the tool no longer issues revisions.
   */
  changedSincePrevious?: boolean;
  /**
   * The version the download was made from, as the document states it ("Working copy after v2.1"). Optional, so no schema change is needed:
   * a record from before version history has none. A download of a saved version is not recorded at all, so this is always a working copy.
   */
  version?: string;
  /** Ids of the optional sections left out of this export (added in schema 1.5.0). Absent means none were left out. */
  omittedSections?: string[];
  /** How many TBD values the exported document listed (added in schema 1.7.0). */
  tbdCount?: number;
  /**
   * Which document of its kind the download was of (schema 1.31.0): the technical requirements document, sampling plan, risk assessment or batch record id,
   * or the part of a split batch record. "Changed since previous download" compares only downloads with the same document id, so two plans (or a whole
   * record and one part of it) are never compared with each other. Absent on records from before 1.31.0 and on documents there is only one of; such a
   * record is compared with the previous download of its kind, as it always was.
   */
  documentId?: string;
  /**
   * Versions behind a TRD seed output (process model, catalog, seed format), so the history says which model produced a file.
   * Present only on the "trd-*" formats; optional, so the project schema version did not change.
   */
  versions?: { processModel: string; catalog: string; format: string; stats?: string; suggestions?: string };
}

/**
 * Revisions and reviewer comments of a file written before schema 1.10.0. They are kept in the file exactly as they were
 * written (GMP: a record is never destroyed because the tool stopped showing it), but they are not shown, not edited and not
 * part of any output. `archivedAt` is when the file was converted.
 */
export interface ArchivedReview {
  archivedAt: string;
  revisions: DocumentRevision[];
  comments: ReviewComment[];
}

/** Export records and the optional-section choice (revisions and comments moved to `archivedReview` in schema 1.10.0). */
export interface DocumentState {
  exports: DocumentExport[];
  archivedReview?: ArchivedReview;
  /**
   * Ids of the optional document sections the user left out (added in schema 1.5.0). Absent or empty means the document
   * includes everything. Only optional sections can be listed; the mandatory ones are always included.
   */
  omittedSections?: string[];
  /** Per template id, per tool block id: what the person chose for content a template's headings have no place for (added in schema 1.37.0). Absent = nothing chosen. */
  unplacedChoices?: Record<string, Record<string, "end" | "nearest" | "out">>;
}

/**
 * One topic of a unit-operation section that the project has switched off (added in schema 1.8.0). GMP: leaving a topic
 * out of an assessment is a scope decision, so it always carries a reason, the person and the time. Values recorded for
 * the topic are kept (inactive), never deleted, so switching the topic back on restores them.
 */
export interface TailoredTopic {
  uo: string;
  topic: string;
  /** Optional since schema 1.10.0 (offered, never required); a document then says "No reason recorded". */
  reason?: string;
  by: string;
  at: string;
}

export interface Tailoring {
  excluded: TailoredTopic[];
}

/**
 * A whole process step (unit operation) the project leaves out of the assessment on both sides (added in schema 1.10.0).
 * GMP: leaving a step out is a scope decision a reviewer must be able to see, so it carries who and when; the reason is
 * offered but optional. Values recorded for the step stay in the project as inactive entries and return when it is included.
 */
export interface ExcludedStep {
  uo: string;
  reason?: string;
  by: string;
  at: string;
}

export interface StepScope {
  excluded: ExcludedStep[];
}
