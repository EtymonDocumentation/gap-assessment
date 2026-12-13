/**
 * What the engine does with each document kind (the data side, the names and the lists, is process-model/doc-kinds.ts). Per kind that has a
 * list in the project: how to read the list, how to put a changed list back, the schema a document of that kind must pass when it comes from
 * a file, and how a document is renamed when it takes another id. Adding a document type that can be exported on its own is one row here
 * and one in the process model.
 */
import { excipientAssessmentSchema, excipientAssessments, mbrRecordSchema, riskAssessmentSchema, samplingPlanSchema, trdDocumentSchema, type DocFileType, type Project } from "@gap/process-model";

export interface ListDoc {
  id: string;
  title: string;
}

export interface ListAccess {
  get(p: Project): ListDoc[];
  set(p: Project, list: ListDoc[]): Project;
  schema: { safeParse(v: unknown): { success: true; data: unknown } | { success: false; error: { issues: { path: PropertyKey[]; code: string; message: string; input?: unknown }[] } } };
  /** The document with its own id changed from `from` to `to` (every string that is exactly the id, and what else carries it). */
  rename(doc: ListDoc, from: string, to: string): ListDoc;
}

/** A copy of `value` with `change` applied to every string; strings are the only leaves that can hold an id. */
export function mapStrings<T>(value: T, change: (s: string, key: string | null) => string, key: string | null = null): T {
  if (typeof value === "string") return change(value, key) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, change, key)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, change, k)])) as T;
  return value;
}

const renameWholeString = (doc: ListDoc, from: string, to: string): ListDoc => mapStrings(doc, (s) => (s === from ? to : s));

/**
 * An excipient fact is stored under its path ("excipient.EXA-001.EXL-001.supplier") and the entry repeats that path, and the schema checks that the
 * two agree. So the assessment's id is also inside those paths, and renaming only the strings that equal the id would break every fact.
 */
function renameExcipient(doc: ListDoc, from: string, to: string): ListDoc {
  const prefix = `excipient.${from}.`;
  const fix = (s: string) => (s === from ? to : s.startsWith(prefix) ? `excipient.${to}.${s.slice(prefix.length)}` : s);
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return fix(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [fix(k), walk(x)]));
    return v;
  };
  return walk(doc) as ListDoc;
}

export const DOC_LISTS: Record<Exclude<DocFileType, "gap">, ListAccess> = {
  sampling: { get: (p) => p.sampling.plans, set: (p, l) => ({ ...p, sampling: { ...p.sampling, plans: l as Project["sampling"]["plans"] } }), schema: samplingPlanSchema as never, rename: renameWholeString },
  risk: { get: (p) => p.risk.assessments, set: (p, l) => ({ ...p, risk: { ...p.risk, assessments: l as Project["risk"]["assessments"] } }), schema: riskAssessmentSchema as never, rename: renameWholeString },
  trd: { get: (p) => p.trd.documents, set: (p, l) => ({ ...p, trd: { ...p.trd, documents: l as Project["trd"]["documents"] } }), schema: trdDocumentSchema as never, rename: renameWholeString },
  mbr: { get: (p) => p.mbr.records, set: (p, l) => ({ ...p, mbr: { ...p.mbr, records: l as Project["mbr"]["records"] } }), schema: mbrRecordSchema as never, rename: renameWholeString },
  excipient: {
    get: (p) => excipientAssessments(p),
    set: (p, l) => ({ ...p, excipients: { ...p.excipients, assessments: l as unknown as NonNullable<Project["excipients"]>["assessments"] } }),
    schema: excipientAssessmentSchema as never,
    rename: renameExcipient,
  },
};
