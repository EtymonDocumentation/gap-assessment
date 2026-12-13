/**
 * Shared process data model.
 *
 * This package is deliberately free of gap-assessment logic so that the
 * future TRD and MBR generators can read the same ProcessModel, Entry and
 * Source structures without restructuring.
 */

import type { SamplingState } from "./sampling";
import type { RiskState } from "./risk";
import type { TrdState } from "./trd";
import type { MbrState } from "./mbr";
import type { ExcipientState } from "./excipient";
import type { FacilityState } from "./facility";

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

export type SourceType =
  | "interview_answer"
  | "user_entry"
  | "imported_file"
  | "catalog_rule"
  | "document_reference"
  /** Reserved for a future backend document-extraction service. Never written by the PoC. */
  | "ai_extraction"
  /** Reserved for a future backend author-interview assistant. Never written by the PoC. */
  | "ai_suggestion";

export interface DocRef {
  docType: string;
  identifier: string;
  title?: string;
  version?: string;
}

export interface Source {
  id: string;
  type: SourceType;
  label: string;
  responder?: { name: string; role?: string };
  date: string;
  file?: { name: string; sha256: string };
  docRef?: DocRef;
  /** Set when an answer is re-answered; the superseded source no longer supports any entry. */
  supersededBy?: string;
}

/**
 * A structural item inside a unit operation (a parameter, piece of equipment,
 * material, in-process control, study or document). Field names are defined
 * by the catalog, which keeps custom parameters and custom unit operations
 * possible without code changes.
 */
export interface ModelItem {
  key: string;
  label: string;
  custom?: boolean;
  fields: Record<string, Entry>;
}

export type CollectionKind = "param" | "equip" | "mat" | "ipc" | "study" | "doc";

export const COLLECTION_KINDS: readonly CollectionKind[] = ["param", "equip", "mat", "ipc", "study", "doc"];

export const COLLECTION_LABELS: Record<CollectionKind, string> = {
  param: "Process parameters",
  equip: "Equipment",
  mat: "Materials and components",
  ipc: "In-process controls and sampling",
  study: "Validation and supporting studies",
  doc: "Procedures, systems and training",
};

export interface UnitOperation {
  key: string;
  label: string;
  custom?: boolean;
  sequence: number;
  /** Unit-operation level fields, e.g. "presence". */
  fields: Record<string, Entry>;
  collections: Record<CollectionKind, Record<string, ModelItem>>;
}

export interface ProcessModel {
  side: Side;
  site: { fields: Record<string, Entry> };
  unitOperations: Record<string, UnitOperation>;
}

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

/** Collections a user can add custom items to. */
export type CustomItemKind = "param" | "equip" | "mat" | "ipc";

export const CUSTOM_ITEM_KINDS: readonly CustomItemKind[] = ["param", "equip", "mat", "ipc"];

/** A unit operation defined by the user. Its key always starts with "x_". */
export interface CustomUnitOperation {
  key: string;
  label: string;
  /** Position among the unit operations (the catalog uses 10, 20, 30...). */
  sequence: number;
  description?: string;
  createdBy: string;
  createdAt: string;
}

/** A parameter, equipment, material or in-process control defined by the user on any unit operation. */
export interface CustomItem {
  /** Unit operation key: a catalog key or the key of a custom unit operation. */
  uo: string;
  coll: CustomItemKind;
  /** Always starts with "x_". Unique within its unit operation. */
  key: string;
  label: string;
  /** Unit dimension from the units table. Required for parameters; for equipment it enables a capacity question. */
  dimension?: string;
  /** Why the item matters (shown as "Why is this asked?"). */
  why?: string;
  createdBy: string;
  createdAt: string;
}

export interface CustomDefinitions {
  unitOperations: CustomUnitOperation[];
  items: CustomItem[];
}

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
  format: "markdown" | "html" | "docx" | "trd-seed-json" | "trd-outline-docx" | "trd-outline-html" | "sampling-plan-docx" | "sampling-plan-html" | "sampling-cmo-instructions-docx" | "sampling-cmo-instructions-html" | "sampling-bom-docx" | "sampling-bom-html" | "risk-assessment-docx" | "risk-assessment-html" | "trd-docx" | "trd-html" | "trd-evidence-docx" | "trd-evidence-html" | "mbr-docx" | "mbr-html" | "excipient-docx" | "excipient-html" | "excipient-markdown";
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

/** Why the project stage is marked for a check (see Project.meta.stageCheck). */
export type StageCheck = "commercial-before-ppq" | "trd-differed";

export interface Project {
  schemaVersion: string;
  meta: {
    id: string;
    title: string;
    createdAt: string;
    createdBy: string;
    /** True for the bundled fictional demonstration project. */
    demo?: boolean;
    /**
     * Set by the 1.29.0 update when the project stage may not be what the team meant (schema 1.29.0). It is shown as a dot on the
     * stage chip, a notice on Home and an open item in every document, until the stage is set again through any editor.
     *  - "commercial-before-ppq": the stage was saved as Commercial before PPQ could be chosen. Nothing was re-mapped.
     *  - "trd-differed": the old TRD form held a stage that differed from the project's own answer; the project's answer was kept.
     */
    stageCheck?: StageCheck;
  };
  /** Versions of the content (catalog, questions, rules, templates) the project was built with. */
  contentRefs: { catalog: string; questions: string; rules: string; templates: string };
  settings: { entrySequence: "paired" | "sequential" };
  interview: {
    responder?: { name: string; role?: string };
    confirmations: SectionConfirmation[];
    /** The "Answering from" bar of the interview (added in schema 1.7.0). Kept in the project so it survives a reload. */
    answeringFrom?: AnsweringFrom;
  };
  /** Shared scoping answers (not compared). */
  scope: Record<string, Entry>;
  processes: { source: ProcessModel; target: ProcessModel };
  /** User-defined unit operations and items. Values recorded against them live in `processes` like any other entry. */
  custom: CustomDefinitions;
  /** Topics switched off for this project (schema 1.8.0). Default and migration: nothing excluded. */
  tailoring: Tailoring;
  /** Process steps left out of the assessment (schema 1.10.0). Default and migration: nothing left out. */
  stepScope: StepScope;
  /** PPQ sampling plans (schema 1.11.0; plan format 1.1.0 since schema 1.12.0, 1.2.0 since schema 1.13.0). Default and migration: none. */
  sampling: SamplingState;
  /** Risk assessments (schema 1.14.0; risk format 1.0.0). Default and migration: none. */
  risk: RiskState;
  /** Technical requirements documents (schema 1.15.0; TRD format 1.0.0). Default and migration: none. */
  trd: TrdState;
  /** Master batch records (schema 1.18.0; MBR format 1.0.0). Default and migration: none. */
  mbr: MbrState;
  /** Export records and the optional-section choice for the generated document. */
  document: DocumentState;
  sources: Source[];
  answers: AnswerRecord[];
  gapOverlays: GapOverlay[];
  changeLog: ChangeEvent[];
  /**
   * Saved versions of the project and the stage reviews (schema 1.30.0). Optional: a project from before 1.30.0 gets an empty one when it is
   * opened. The history lives INSIDE the project record on purpose: it then travels with every existing path (export, import, copy, server
   * save, conflict check, offline cache) and cannot drift from the project it describes.
   */
  versionHistory?: VersionHistory;
  /**
   * Excipient assessments (schema 1.31.0; excipient format 1.0.0). Optional: a project from before 1.31.0 gets { assessments: [] } when it is opened.
   * Everything about an excipient, including its links to the other modules, is kept here, so no other format changed.
   */
  excipients?: ExcipientState;
  /** Facility areas for the interview maps (schema 1.33.0). Optional; absent means none. */
  facility?: FacilityState;
}

/** Who is acting and when. Passed explicitly so engine functions stay pure and testable. */
export interface Actor {
  name: string;
  role?: string;
  at: string;
}

// ------------------------------------------------------------------ version history (schema 1.30.0)

/**
 * Why a version was saved. "start" = the project as it was when version history began; "stage-change" = the major version a change of the
 * project stage always saves; "manual" = "Save a version"; "before-change" = saved automatically before a stage change so no edit is missing.
 */
export type VersionKind = "start" | "stage-change" | "manual" | "before-change";

/** The whole project as JSON WITHOUT its version history, gzip-compressed and base64-coded. A saved version is never edited. */
export interface VersionSnapshot {
  encoding: "gzip-base64";
  data: string;
}

export interface VersionEntry {
  id: string;
  major: number;
  minor: number;
  /** "v2", "v2.1". Never repeated, even after a version was removed. */
  label: string;
  kind: VersionKind;
  at: string;
  /** The person's name, free text (as in the change log). */
  by: string;
  /** The project stage then; undefined = not set. */
  stage?: string;
  /** For a stage change: the stage before it; undefined = it was not set. */
  fromStage?: string;
  reason: string;
  /** Hash of the canonical JSON of the project without its history; equal fingerprints = nothing changed since. */
  fingerprint: string;
  /** What this version takes up in the project record (the length of snapshot.data). */
  bytes: number;
  snapshot: VersionSnapshot;
}

/** The trace a removed version leaves, so numbers never repeat and the gap is visible. */
export interface VersionRemoval {
  label: string;
  major: number;
  minor: number;
  kind: VersionKind;
  stage?: string;
  /** When the removed version had been saved. */
  savedAt: string;
  /** When and by whom it was removed, and why. */
  at: string;
  by: string;
  reason: string;
}

export type ReviewDoc = "gap" | "trd" | "sampling" | "mbr" | "risk";

/** One thing to look at after a stage change. The texts are frozen when the stage changes: a later edit does not rewrite the review. */
export interface ReviewItem {
  /** Same key = same question in a later review (see carried). Per document: "T1@TRD-001". */
  key: string;
  doc: ReviewDoc;
  title: string;
  before: string;
  after: string;
  check: string;
  /** The app page where the item can be looked at. */
  link: string;
  /** Ticked: who, when, and an optional note. Absent = open. */
  reviewed?: { by: string; at: string; note?: string };
  /** The item was still open in an earlier review and was carried into this one as one item. */
  carried?: { fromReviewId: string; sinceStage?: string; sinceLabel: string };
  /** A later review took this open item over; it no longer counts as open here. */
  replaced?: { byReviewId: string; at: string };
}

export interface StageReview {
  id: string;
  versionId: string;
  versionLabel: string;
  fromStage?: string;
  toStage: string;
  direction: "forward" | "back" | "first-set";
  reason: string;
  at: string;
  by: string;
  items: ReviewItem[];
}

export interface VersionHistory {
  /** Oldest first. */
  entries: VersionEntry[];
  reviews: StageReview[];
  /** Removed versions, oldest removal first. Absent = none were removed. */
  removed?: VersionRemoval[];
}
