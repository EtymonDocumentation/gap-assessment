import { z } from "zod";
import { SCHEMA_VERSION, newId } from "../entries";
import { isValidCustomKey } from "../custom";
import { categoryToType, samplingStateSchema } from "../sampling";
import { EXPORT_FORMAT_IDS } from "../export-formats";
import { REVIEW_DOCS, type ReviewDoc } from "../doc-kinds";
import { riskStateSchema } from "../risk";
import { trdStateSchema } from "../trd";
import { mbrStateSchema } from "../mbr";
import { buildExcipientSchemas } from "../excipient";
import { facilityStateSchema } from "../facility";

const quantity = z.object({ value: z.number().finite(), unit: z.string().min(1) });
// Strict, so a malformed quantity (e.g. missing unit) is rejected instead of being silently read as an empty range.
const range = z.object({ min: quantity.optional(), max: quantity.optional() }).strict();
export const entryValueSchema = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), quantity, range]);
const entryValue = entryValueSchema;

const tbdSchema = z.object({
  bestGuess: entryValue.optional(),
  owner: z.string().optional(),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a due date is YYYY-MM-DD").optional(),
  note: z.string().optional(),
});
const locationSchema = z.object({ section: z.string().optional(), page: z.string().optional() });
// "unknown" was retired in schema 1.9.0 (merged into "tbd"): new writes of it are rejected, and an old file is converted on load.
const STATUSES = ["established", "tbd", "not_applicable", "not_established"] as const;

const verificationSchema = z.object({
  by: z.string(),
  role: z.string().optional(),
  at: z.string(),
  fingerprint: z.string(),
  status: z.enum(STATUSES).optional(),
  sameAsSource: z.boolean().optional(),
  selfVerification: z.boolean().optional(),
});

export const entrySchema = z
  .object({
    id: z.string().min(1),
    path: z.string().min(1),
    status: z.enum(STATUSES),
    value: entryValue.optional(),
    sameAsSource: z.boolean().optional(),
    justification: z.string().optional(),
    tbd: tbdSchema.optional(),
    sourceLocations: z.record(z.string(), locationSchema).optional(),
    sourceIds: z.array(z.string()),
    recordedBy: z.string(),
    recordedAt: z.string(),
    revision: z.number().int().nonnegative(),
    verification: verificationSchema.optional(),
  })
  .superRefine((e, ctx) => {
    if (e.status === "established" && e.value === undefined && !e.sameAsSource) {
      ctx.addIssue({ code: "custom", message: `Established entry ${e.path} has no value` });
    }
    if (e.status !== "established" && e.value !== undefined) {
      ctx.addIssue({ code: "custom", message: `Entry ${e.path} has a value but status ${e.status}` });
    }
    if (e.status === "established" && e.sourceIds.length === 0) {
      ctx.addIssue({ code: "custom", message: `Established entry ${e.path} has no source` });
    }
    // A TBD best guess lives in `tbd`, never in `value`: a guess is not an established fact and must not be mistaken for one.
    if (e.status === "tbd" && !e.tbd) ctx.addIssue({ code: "custom", message: `TBD entry ${e.path} has no TBD details` });
    if (e.status !== "tbd" && e.tbd) ctx.addIssue({ code: "custom", message: `Entry ${e.path} has TBD details but status ${e.status}` });
    for (const id of Object.keys(e.sourceLocations ?? {})) {
      if (!e.sourceIds.includes(id)) ctx.addIssue({ code: "custom", message: `Entry ${e.path} has a location for a source it does not cite` });
    }
    if (e.status === "not_applicable" && !e.justification?.trim()) {
      ctx.addIssue({ code: "custom", message: `Not-applicable entry ${e.path} needs a justification` });
    }
  });

// Schema 1.31.0. The facts of an excipient line are the same entries the gap assessment uses.
const excipientSchemas = buildExcipientSchemas(entrySchema);
export const excipientAssessmentSchema = excipientSchemas.assessment;
export const excipientStateSchema = excipientSchemas.state;

const fields = z.record(z.string(), entrySchema);
const item = z.object({ key: z.string(), label: z.string(), custom: z.boolean().optional(), fields });
const collections = z.object({
  param: z.record(z.string(), item),
  equip: z.record(z.string(), item),
  mat: z.record(z.string(), item),
  ipc: z.record(z.string(), item),
  study: z.record(z.string(), item),
  doc: z.record(z.string(), item),
});
const unitOperation = z.object({
  key: z.string(),
  label: z.string(),
  custom: z.boolean().optional(),
  sequence: z.number(),
  fields,
  collections,
});
const processModel = (side: "source" | "target") =>
  z.object({
    side: z.literal(side),
    site: z.object({ fields }),
    unitOperations: z.record(z.string(), unitOperation),
  });

const severity = z.enum(["high", "medium", "low", "none"]);

const customKey = z.string().refine(isValidCustomKey, "must be a custom key: x_ followed by lowercase letters, digits and underscores");

export const customSchema = z
  .object({
    unitOperations: z.array(
      z.object({
        key: customKey,
        label: z.string().trim().min(1),
        sequence: z.number().finite(),
        description: z.string().optional(),
        createdBy: z.string(),
        createdAt: z.string(),
      }),
    ),
    items: z.array(
      z.object({
        uo: z.string().min(1),
        coll: z.enum(["param", "equip", "mat", "ipc"]),
        key: customKey,
        label: z.string().trim().min(1),
        dimension: z.string().min(1).optional(),
        why: z.string().optional(),
        createdBy: z.string(),
        createdAt: z.string(),
      }),
    ),
  })
  .superRefine((c, ctx) => {
    const uos = new Set<string>();
    for (const u of c.unitOperations) {
      if (uos.has(u.key)) ctx.addIssue({ code: "custom", message: `Duplicate custom unit operation ${u.key}` });
      uos.add(u.key);
    }
    const seen = new Set<string>();
    for (const i of c.items) {
      const id = `${i.uo}.${i.coll}.${i.key}`;
      if (seen.has(id)) ctx.addIssue({ code: "custom", message: `Duplicate custom item ${id}` });
      seen.add(id);
      if (i.uo.startsWith("x_") && !uos.has(i.uo)) ctx.addIssue({ code: "custom", message: `Custom item ${id} belongs to an undefined custom unit operation` });
      if (i.coll === "param" && !i.dimension) ctx.addIssue({ code: "custom", message: `Custom parameter ${id} needs a unit dimension` });
    }
  });

// A reason is offered but optional (schema 1.10.0, product owner): when it is empty the document says "No reason recorded"
// instead of refusing the scope decision. Who and when are always kept.
export const tailoringSchema = z
  .object({
    excluded: z.array(
      z.object({
        uo: z.string().min(1),
        topic: z.string().min(1),
        reason: z.string().trim().min(1).optional(),
        by: z.string(),
        at: z.string(),
      }),
    ),
  })
  .superRefine((t, ctx) => {
    const seen = new Set<string>();
    for (const e of t.excluded) {
      const id = `${e.uo}/${e.topic}`;
      if (seen.has(id)) ctx.addIssue({ code: "custom", message: `Topic ${id} is excluded twice` });
      seen.add(id);
    }
  });

export const stepScopeSchema = z
  .object({
    excluded: z.array(
      z.object({
        uo: z.string().min(1),
        reason: z.string().trim().min(1).optional(),
        by: z.string(),
        at: z.string(),
      }),
    ),
  })
  .superRefine((t, ctx) => {
    const seen = new Set<string>();
    for (const e of t.excluded) {
      if (seen.has(e.uo)) ctx.addIssue({ code: "custom", message: `Process step ${e.uo} is left out twice` });
      seen.add(e.uo);
    }
  });

const templateRecord = z.object({
  mode: z.enum(["builtin", "their_look", "mapped", "tags"]),
  name: z.string().trim().min(1),
  version: z.string(),
  sha256: z.string().optional(),
  fileName: z.string().optional(),
});

export const documentStateSchema = z.object({
  exports: z.array(
    z.object({
      at: z.string(),
      by: z.string().optional(),
      format: z.enum(EXPORT_FORMAT_IDS),
      template: templateRecord,
      revision: z.number().int().positive().optional(),
      fingerprint: z.string(),
      changedSinceRevision: z.boolean().optional(),
      changedSincePrevious: z.boolean().optional(),
      documentId: z.string().min(1).optional(),
      version: z.string().optional(),
      omittedSections: z.array(z.string()).optional(),
      tbdCount: z.number().int().nonnegative().optional(),
      versions: z.object({ processModel: z.string(), catalog: z.string(), format: z.string(), stats: z.string().optional(), suggestions: z.string().optional() }).optional(),
    }),
  ),
  omittedSections: z.array(z.string()).optional(),
  /** Per template id and per tool block id: where content that a template's headings have no place for goes ("end", "nearest", "out"). Absent = nothing chosen (schema 1.37.0). */
  unplacedChoices: z.record(z.string(), z.record(z.string(), z.enum(["end", "nearest", "out"]))).optional(),
  // Old revisions and reviewer comments, kept exactly as written. They are deliberately not described field by field: the
  // tool no longer reads them, and a strict shape here could only ever reject or alter a record that must stay untouched.
  archivedReview: z
    .object({ archivedAt: z.string(), revisions: z.array(z.unknown()), comments: z.array(z.unknown()) })
    .optional(),
});

const versionKind = z.enum(["start", "stage-change", "manual", "before-change"]);
const reviewItemSchema = z.object({
  key: z.string(),
  // Read from the document-kind list (not typed out here) so every document that can have a stage review is accepted on
  // load. A hand-typed list once left the excipient assessment out, so such an item would have been refused.
  doc: z.enum(REVIEW_DOCS as [ReviewDoc, ...ReviewDoc[]]),
  title: z.string(),
  before: z.string(),
  after: z.string(),
  check: z.string(),
  link: z.string(),
  reviewed: z.object({ by: z.string(), at: z.string(), note: z.string().optional() }).optional(),
  carried: z.object({ fromReviewId: z.string(), sinceStage: z.string().optional(), sinceLabel: z.string() }).optional(),
  replaced: z.object({ byReviewId: z.string(), at: z.string() }).optional(),
});
/** Schema 1.30.0. The snapshot is deliberately not opened here: parseProject reads (and migrates) it when a version is opened. */
const versionHistorySchema = z.object({
  entries: z.array(
    z.object({
      id: z.string(),
      major: z.number().int().nonnegative(),
      minor: z.number().int().nonnegative(),
      label: z.string(),
      kind: versionKind,
      at: z.string(),
      by: z.string(),
      stage: z.string().optional(),
      fromStage: z.string().optional(),
      reason: z.string(),
      fingerprint: z.string(),
      bytes: z.number().int().nonnegative(),
      snapshot: z.object({ encoding: z.literal("gzip-base64"), data: z.string() }),
    }),
  ),
  reviews: z.array(
    z.object({
      id: z.string(),
      versionId: z.string(),
      versionLabel: z.string(),
      fromStage: z.string().optional(),
      toStage: z.string(),
      direction: z.enum(["forward", "back", "first-set"]),
      reason: z.string(),
      at: z.string(),
      by: z.string(),
      items: z.array(reviewItemSchema),
    }),
  ),
  removed: z
    .array(
      z.object({
        label: z.string(),
        major: z.number().int().nonnegative(),
        minor: z.number().int().nonnegative(),
        kind: versionKind,
        stage: z.string().optional(),
        savedAt: z.string(),
        at: z.string(),
        by: z.string(),
        reason: z.string(),
      }),
    )
    .optional(),
});

export const projectSchema = z.object({
  schemaVersion: z.string(),
  meta: z.object({
    id: z.string(),
    title: z.string(),
    createdAt: z.string(),
    createdBy: z.string(),
    demo: z.boolean().optional(),
    stageCheck: z.enum(["commercial-before-ppq", "trd-differed"]).optional(),
  }),
  contentRefs: z.object({ catalog: z.string(), questions: z.string(), rules: z.string(), templates: z.string() }),
  settings: z.object({ entrySequence: z.enum(["paired", "sequential"]) }),
  interview: z.object({
    responder: z.object({ name: z.string(), role: z.string().optional() }).optional(),
    confirmations: z.array(
      z.object({ sectionId: z.string(), side: z.enum(["source", "target", "shared", "both"]), by: z.string(), at: z.string() }),
    ),
    answeringFrom: z
      .object({ sourceId: z.string(), sides: z.enum(["source", "target", "both"]), section: z.string().optional(), page: z.string().optional() })
      .optional(),
  }),
  scope: fields,
  processes: z.object({ source: processModel("source"), target: processModel("target") }),
  custom: customSchema,
  tailoring: tailoringSchema,
  stepScope: stepScopeSchema,
  sampling: samplingStateSchema,
  risk: riskStateSchema,
  trd: trdStateSchema,
  mbr: mbrStateSchema,
  document: documentStateSchema,
  sources: z.array(
    z.object({
      id: z.string(),
      type: z.enum([
        "interview_answer",
        "user_entry",
        "imported_file",
        "catalog_rule",
        "document_reference",
        "ai_extraction",
        "ai_suggestion",
      ]),
      label: z.string(),
      responder: z.object({ name: z.string(), role: z.string().optional() }).optional(),
      date: z.string(),
      file: z.object({ name: z.string(), sha256: z.string() }).optional(),
      docRef: z
        .object({ docType: z.string(), identifier: z.string(), title: z.string().optional(), version: z.string().optional() })
        .optional(),
      supersededBy: z.string().optional(),
    }),
  ),
  answers: z.array(
    z.object({
      id: z.string(),
      questionId: z.string(),
      side: z.enum(["source", "target", "shared"]),
      kind: z.string(),
      raw: z.unknown(),
      sourceId: z.string(),
      by: z.string(),
      at: z.string(),
      fromSavedSet: z.object({ name: z.string(), savedAt: z.string() }).optional(),
    }),
  ),
  gapOverlays: z.array(
    z.object({
      gapKey: z.string(),
      severityOverride: z
        .object({ value: severity, justification: z.string().trim().min(1), by: z.string(), at: z.string() })
        .optional(),
      owner: z.string().optional(),
      status: z.enum(["open", "in_progress", "closed", "accepted_no_action"]),
      notes: z.string().optional(),
      updatedBy: z.string().optional(),
      updatedAt: z.string().optional(),
    }),
  ),
  versionHistory: versionHistorySchema.optional(),
  excipients: excipientStateSchema.optional(),
  // Schema 1.33.0 (M14): the facility areas the interview maps use. Optional; absent means none.
  facility: facilityStateSchema.optional(),
  changeLog: z.array(
    z.object({
      at: z.string(),
      by: z.string(),
      action: z.string(),
      path: z.string().optional(),
      detail: z.string().optional(),
      before: z.unknown().optional(),
      after: z.unknown().optional(),
    }),
  ),
});