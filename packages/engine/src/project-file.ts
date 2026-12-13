/**
 * Project files and single-document files (ease-of-use pass 3, job D).
 *
 * A project file (the whole project as JSON) has always existed. Since schema 1.38.0 each document can also be exported ON ITS OWN
 * (gap assessment, sampling plan, risk assessment, TRD, batch record) and imported INTO an existing project, or as a new project that
 * holds only that document. Three product rules drive this file:
 *  - Nothing breaks silently. A document points at other things (a batch record at the TRD it was built from, a risk item at sampling
 *    points, a sampling plan at a custom unit operation, everything at its sources). The file carries what it can carry (the sources it
 *    cites, the custom unit operations it uses) and says in plain words which links could not be kept ("Not linked"), so a person
 *    never finds a dangling reference by surprise.
 *  - Replacing is never a loss. Before a project or a document is replaced, the project is saved as a version (history), with the
 *    person's reason, and the change log says what was replaced. Opening that version brings back everything.
 *  - Plain words. Every problem a file can have is reported in the words the site uses (see plainProblem in the process model).
 */
import {
  emptyProject,
  excipientAssessments,
  ImportError,
  isCustomKey,
  isNewerSchemaVersion,
  mbrRecordSchema,
  NEWER_FILE,
  NOT_A_PROJECT_FILE,
  parseProject,
  plainProblem,
  projectSchema,
  riskAssessmentSchema,
  samplingPlanSchema,
  SCHEMA_VERSION,
  trdDocumentSchema,
  type Actor,
  type Project,
  type Source,
} from "@gap/process-model";
import { REASON_MAX, REASON_MIN, saveVersion } from "./version-history";

export type DocFileType = "gap" | "sampling" | "risk" | "trd" | "mbr";
export const DOC_FILE_TYPES: readonly DocFileType[] = ["gap", "sampling", "risk", "trd", "mbr"];

/** The first schema version that has single-document files. */
const FIRST_DOCUMENT_FILE_VERSION = "1.38.0";

/** What each document is called, in the words the site uses. */
export const DOC_WORDS: Record<DocFileType, { one: string; many: string }> = {
  gap: { one: "gap assessment", many: "gap assessments" },
  sampling: { one: "sampling plan", many: "sampling plans" },
  risk: { one: "risk assessment", many: "risk assessments" },
  trd: { one: "technical requirements document (TRD)", many: "technical requirements documents (TRDs)" },
  mbr: { one: "batch record", many: "batch records" },
};

/** The parts of a project that together are the gap assessment: what was asked and answered, and what the answers describe. */
const GAP_KEYS = ["interview", "scope", "processes", "custom", "tailoring", "stepScope", "answers", "gapOverlays", "excipients", "facility"] as const;
type GapKey = (typeof GAP_KEYS)[number];
export type GapPart = Partial<Pick<Project, GapKey>>;

export interface DocLink {
  kind: "trd" | "sampling" | "sampling-point" | "excipient" | "gap-register" | "custom-unit";
  id: string;
  /** The title the other document had when the file was made: a link is only "linked" when the project has the same one. */
  title?: string;
}

export interface DocumentFile {
  fileKind: "document";
  schemaVersion: string;
  docType: DocFileType;
  exportedAt: string;
  from: { projectId: string; projectTitle: string };
  contentRefs: Project["contentRefs"];
  /** The document's name as it is listed ("SPL-001: Plan title"), and in plain words what the file holds. */
  name: string;
  holds: string;
  /** The document itself: a plan, an assessment, a TRD, a batch record, or (gap) the parts of the project that make the gap assessment. */
  document: unknown;
  /** The sources the document cites, so its references to them stay valid in the project that takes it. */
  sources: Source[];
  /** Custom unit operations the document uses (plain definitions); added to the project when it has none by that key. */
  customUnits: Project["custom"]["unitOperations"];
  links: DocLink[];
}

// ------------------------------------------------------------------ what a project holds, in plain words

export interface Holds {
  gap: boolean;
  sampling: number;
  risk: number;
  trd: number;
  mbr: number;
}

/** True when the project's gap assessment has anything in it (an answer, a scope choice or a process description). */
export function gapHasContent(p: Project): boolean {
  const side = (s: "source" | "target") => Object.keys(p.processes[s].site.fields).length > 0 || Object.keys(p.processes[s].unitOperations).length > 0;
  return p.answers.length > 0 || Object.keys(p.scope).length > 0 || side("source") || side("target");
}

export function holdsOf(p: Project): Holds {
  return { gap: gapHasContent(p), sampling: p.sampling.plans.length, risk: p.risk.assessments.length, trd: p.trd.documents.length, mbr: p.mbr.records.length };
}

const count = (n: number, w: { one: string; many: string }) => `${n} ${n === 1 ? w.one : w.many}`;

/** "gap assessment, 2 sampling plans and 1 batch record", or "no documents yet". */
export function holdsText(h: Holds): string {
  const parts: string[] = [];
  if (h.gap) parts.push("gap assessment");
  if (h.sampling) parts.push(count(h.sampling, DOC_WORDS.sampling));
  if (h.risk) parts.push(count(h.risk, DOC_WORDS.risk));
  if (h.trd) parts.push(count(h.trd, DOC_WORDS.trd));
  if (h.mbr) parts.push(count(h.mbr, DOC_WORDS.mbr));
  if (parts.length === 0) return "no documents yet";
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// ------------------------------------------------------------------ the lists a document lives in

interface ListDoc {
  id: string;
  title: string;
}
interface ListAccess {
  get(p: Project): ListDoc[];
  set(p: Project, list: ListDoc[]): Project;
  schema: { safeParse(v: unknown): { success: true; data: unknown } | { success: false; error: { issues: { path: PropertyKey[]; code: string; message: string; input?: unknown }[] } } };
}
const LISTS: Record<Exclude<DocFileType, "gap">, ListAccess> = {
  sampling: { get: (p) => p.sampling.plans, set: (p, l) => ({ ...p, sampling: { ...p.sampling, plans: l as Project["sampling"]["plans"] } }), schema: samplingPlanSchema as never },
  risk: { get: (p) => p.risk.assessments, set: (p, l) => ({ ...p, risk: { ...p.risk, assessments: l as Project["risk"]["assessments"] } }), schema: riskAssessmentSchema as never },
  trd: { get: (p) => p.trd.documents, set: (p, l) => ({ ...p, trd: { ...p.trd, documents: l as Project["trd"]["documents"] } }), schema: trdDocumentSchema as never },
  mbr: { get: (p) => p.mbr.records, set: (p, l) => ({ ...p, mbr: { ...p.mbr, records: l as Project["mbr"]["records"] } }), schema: mbrRecordSchema as never },
};

/** The documents of one kind that the project already has, as "SPL-001: Title". Empty for the gap assessment (there is only one). */
export function documentsOfType(p: Project, type: DocFileType): { id: string; title: string; label: string }[] {
  if (type === "gap") return [];
  return LISTS[type].get(p).map((d) => ({ id: d.id, title: d.title, label: `${d.id}: ${d.title}` }));
}

// ------------------------------------------------------------------ walking a document

function walk(value: unknown, visit: (key: string | null, v: unknown) => void, key: string | null = null): void {
  visit(key, value);
  if (Array.isArray(value)) for (const v of value) walk(v, visit, null);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, visit, k);
}

/** A copy of `value` with `change` applied to every string; strings are the only leaves that can hold an id. */
function mapStrings<T>(value: T, change: (s: string, key: string | null) => string, key: string | null = null): T {
  if (typeof value === "string") return change(value, key) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, change, key)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, change, k)])) as T;
  return value;
}

function sourceIdsIn(document: unknown): Set<string> {
  const ids = new Set<string>();
  walk(document, (k, v) => {
    if (k === "sourceIds" && Array.isArray(v)) for (const s of v) if (typeof s === "string") ids.add(s);
    if (k === "sourceId" && typeof v === "string") ids.add(v);
  });
  return ids;
}

function customKeysIn(document: unknown): Set<string> {
  const keys = new Set<string>();
  walk(document, (_k, v) => {
    if (typeof v === "string" && isCustomKey(v)) keys.add(v);
  });
  return keys;
}

/** What the document in `payload` points at outside itself, with the titles the other documents have in `project`. */
function linksOf(payload: unknown, ownId: string, project: Project, customUnits: readonly { key: string }[]): DocLink[] {
  const out: DocLink[] = [];
  const seen = new Set<string>();
  const add = (l: DocLink) => {
    const k = `${l.kind}:${l.id}`;
    if (l.id === ownId || seen.has(k)) return;
    seen.add(k);
    out.push(l);
  };
  walk(payload, (k, v) => {
    if (k === "trdId" && typeof v === "string") {
      const t = project.trd.documents.find((d) => d.id === v);
      add({ kind: "trd", id: v, ...(t ? { title: t.title } : {}) });
    } else if (k === "planId" && typeof v === "string") {
      const t = project.sampling.plans.find((d) => d.id === v);
      add({ kind: "sampling", id: v, ...(t ? { title: t.title } : {}) });
    } else if (k === "samplingPointIds" && Array.isArray(v)) {
      for (const id of v) if (typeof id === "string") add({ kind: "sampling-point", id });
    } else if (k === "assessmentId" && typeof v === "string") {
      add({ kind: "excipient", id: v });
    } else if (k === "gapIds" && Array.isArray(v)) {
      for (const id of v) if (typeof id === "string") add({ kind: "gap-register", id });
    }
  });
  for (const u of customUnits) add({ kind: "custom-unit", id: u.key });
  return out;
}

// ------------------------------------------------------------------ export

const idAndTitle = (d: ListDoc) => `${d.id}: ${d.title}`;

/**
 * One document of the project as a file. `docId` names the plan, assessment, TRD or batch record; the gap assessment has no id.
 * Throws when the document is not in the project.
 */
export function exportDocumentFile(project: Project, type: DocFileType, docId?: string, now = new Date().toISOString()): DocumentFile {
  let document: unknown;
  let name: string;
  let ownId = "";
  if (type === "gap") {
    const part: GapPart = {};
    for (const k of GAP_KEYS) if (project[k] !== undefined) (part as Record<string, unknown>)[k] = project[k];
    document = part;
    name = "Gap assessment";
  } else {
    const doc = LISTS[type].get(project).find((d) => d.id === docId);
    if (!doc) throw new Error(`That ${DOC_WORDS[type].one} is not in this project.`);
    document = doc;
    name = idAndTitle(doc);
    ownId = doc.id;
  }
  const wanted = sourceIdsIn(document);
  const sources = project.sources.filter((s) => wanted.has(s.id));
  const customUnits = project.custom.unitOperations.filter((u) => type === "gap" || customKeysIn(document).has(u.key));
  // For the gap assessment the custom units are part of the document itself (`custom`), so they are not carried twice.
  const carriedUnits = type === "gap" ? [] : customUnits;
  return {
    fileKind: "document",
    schemaVersion: SCHEMA_VERSION,
    docType: type,
    exportedAt: now,
    from: { projectId: project.meta.id, projectTitle: project.meta.title },
    contentRefs: project.contentRefs,
    name,
    holds: type === "gap" ? "the gap assessment (interview answers, scope, process descriptions and the sources they cite)" : `one ${DOC_WORDS[type].one}: ${name}`,
    document,
    sources,
    customUnits: carriedUnits,
    links: type === "gap" ? [] : linksOf(document, ownId, project, carriedUnits),
  };
}

/** The sentence shown after a single-document export. */
export function exportedDocumentMessage(fileName: string, file: DocumentFile): string {
  return `Exported ${fileName}. It holds ${file.holds}. It does not hold the rest of the project.`;
}

/** The sentence shown after a whole-project export. */
export function exportedProjectMessage(fileName: string, project: Project): string {
  return `Exported ${fileName}. It holds the whole project: ${holdsText(holdsOf(project))}, with the version history and the change log.`;
}

// ------------------------------------------------------------------ reading a file

export type ReadFile = { kind: "project"; project: Project } | { kind: "document"; file: DocumentFile };

const gapPartSchema = projectSchema.pick({
  interview: true,
  scope: true,
  processes: true,
  custom: true,
  tailoring: true,
  stepScope: true,
  answers: true,
  gapOverlays: true,
  excipients: true,
  facility: true,
});

function problemsMessage(what: string, issues: { path: PropertyKey[]; code: string; message: string; input?: unknown }[]): ImportError {
  const plain = issues.slice(0, 20).map((i) => plainProblem(i));
  const first = plain.slice(0, 3).join("; ");
  const more = issues.length > 3 ? `; and ${issues.length - 3} more` : "";
  return new ImportError(`This file looks like a Cascade ${what}, but part of it is not valid, so nothing was imported. Problems found: ${first}${more}`, issues.slice(0, 20).map((i) => `${i.path.join(".")}: ${i.message}`), plain);
}

/**
 * Reads the text of a file the person chose on the Home page: a whole project or a single document. Every failure is an ImportError whose
 * message is in plain words (not JSON, not a Cascade file, a newer Cascade, or what exactly is not valid).
 */
export function readImportFile(text: string): ReadFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportError(NOT_A_PROJECT_FILE);
  }
  if (json && typeof json === "object" && !Array.isArray(json) && (json as { fileKind?: unknown }).fileKind === "document") return { kind: "document", file: readDocumentFile(json as Record<string, unknown>) };
  return { kind: "project", project: parseProject(json) };
}

function readDocumentFile(raw: Record<string, unknown>): DocumentFile {
  const version = String(raw.schemaVersion ?? "");
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new ImportError(NOT_A_PROJECT_FILE);
  if (isNewerSchemaVersion(version)) throw new ImportError(NEWER_FILE);
  if (version.localeCompare(FIRST_DOCUMENT_FILE_VERSION, undefined, { numeric: true }) < 0) {
    throw new ImportError(`This file was saved by an older version of Cascade (${version}) that this site can no longer read`);
  }
  // A file from an older minor version of the same schema holds the same document shape (the migrations since 1.38.0 that change a document
  // would be applied here; there are none yet).
  const type = raw.docType;
  if (typeof type !== "string" || !DOC_FILE_TYPES.includes(type as DocFileType)) throw new ImportError(NOT_A_PROJECT_FILE);
  const docType = type as DocFileType;
  const from = raw.from as { projectId?: unknown; projectTitle?: unknown } | undefined;
  if (!from || typeof from.projectId !== "string" || typeof from.projectTitle !== "string") throw new ImportError(NOT_A_PROJECT_FILE);

  let document: unknown;
  if (docType === "gap") {
    const r = gapPartSchema.safeParse(raw.document);
    if (!r.success) throw problemsMessage("document file (gap assessment)", r.error.issues as never);
    document = r.data;
  } else {
    const r = LISTS[docType].schema.safeParse(raw.document);
    if (!r.success) throw problemsMessage(`document file (${DOC_WORDS[docType].one})`, r.error.issues);
    document = r.data;
  }
  const sources = projectSchema.shape.sources.safeParse(raw.sources ?? []);
  if (!sources.success) throw problemsMessage("document file (its sources)", sources.error.issues as never);
  const units = projectSchema.shape.custom.shape.unitOperations.safeParse(raw.customUnits ?? []);
  if (!units.success) throw problemsMessage("document file (its custom unit operations)", units.error.issues as never);
  const links = Array.isArray(raw.links) ? (raw.links as unknown[]).filter((l): l is DocLink => !!l && typeof (l as DocLink).id === "string" && typeof (l as DocLink).kind === "string") : [];
  const contentRefs = projectSchema.shape.contentRefs.safeParse(raw.contentRefs);
  if (!contentRefs.success) throw problemsMessage("document file", contentRefs.error.issues as never);
  const doc = document as ListDoc;
  const name = docType === "gap" ? "Gap assessment" : idAndTitle(doc);
  return {
    fileKind: "document",
    schemaVersion: version,
    docType,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    from: { projectId: from.projectId, projectTitle: from.projectTitle },
    contentRefs: contentRefs.data,
    name,
    holds: typeof raw.holds === "string" ? raw.holds : docType === "gap" ? "the gap assessment" : `one ${DOC_WORDS[docType].one}: ${name}`,
    document,
    sources: sources.data as Source[],
    customUnits: units.data as DocumentFile["customUnits"],
    links,
  };
}

// ------------------------------------------------------------------ importing a document into a project

export type DocumentChoice =
  | { mode: "add" }
  /** `targetId` is the id of the document that is replaced (ignored for the gap assessment, which a project has once). */
  | { mode: "replace"; targetId?: string; reason: string };

export interface DocumentImportReport {
  project: Project;
  /** One plain sentence: what was done ("Added sampling plan SPL-002: Title"). */
  summary: string;
  /** Other things the import added so the document keeps working (sources, custom unit operations). */
  alsoAdded: string[];
  /** Links the document could not keep, in plain words. The same lines are in the change log. */
  notLinked: string[];
  /** The version the project was saved as before it was replaced (replace only). */
  savedVersion?: string;
}

/** The next free id with the same prefix and width ("SPL-002"). */
function nextIdLike(id: string, taken: ReadonlySet<string>): string {
  const m = /^([A-Za-z]+-)(\d+)$/.exec(id);
  if (!m) return id;
  let n = Number(m[2]);
  const width = Math.max(3, m[2]!.length);
  while (taken.has(`${m[1]}${String(n).padStart(width, "0")}`)) n++;
  return `${m[1]}${String(n).padStart(width, "0")}`;
}

/** Why a replace reason is refused, or null. */
export function reasonProblem(reason: string): string | null {
  const why = reason.trim();
  if (why.length < REASON_MIN) return "Say why it is replaced (at least 3 characters).";
  if (why.length > REASON_MAX - 120) return `The reason can be at most ${REASON_MAX - 120} characters.`;
  return null;
}

/** What the project does with the file: can the document just be added, or is there one it would replace? */
export function documentImportOptions(project: Project, file: DocumentFile): { canAdd: boolean; existing: { id: string; label: string }[]; gapHasContent: boolean } {
  if (file.docType === "gap") return { canAdd: !gapHasContent(project), existing: [], gapHasContent: gapHasContent(project) };
  return { canAdd: true, existing: documentsOfType(project, file.docType).map((d) => ({ id: d.id, label: d.label })), gapHasContent: false };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The links of the file, checked against the project that now holds the document. Plain lines for the ones that are not linked. */
function checkLinks(file: DocumentFile, project: Project): string[] {
  const sameProject = file.from.projectId === project.meta.id;
  const lines: string[] = [];
  const gapIds: string[] = [];
  const holder = `This ${DOC_WORDS[file.docType].one}`;
  for (const l of file.links) {
    switch (l.kind) {
      case "trd": {
        const t = project.trd.documents.find((d) => d.id === l.id);
        if (!t) lines.push(`Not linked: ${holder} refers to ${l.id}${l.title ? ` ("${l.title}")` : ""}, which is not in this project.`);
        else if (l.title && !sameName(t.title, l.title)) lines.push(`Not linked: ${holder} refers to ${l.id} ("${l.title}"), but in this project ${l.id} is called "${t.title}". Check that it is the same document.`);
        break;
      }
      case "sampling": {
        const t = project.sampling.plans.find((d) => d.id === l.id);
        if (!t) lines.push(`Not linked: ${holder} refers to ${l.id}${l.title ? ` ("${l.title}")` : ""}, which is not in this project.`);
        else if (l.title && !sameName(t.title, l.title)) lines.push(`Not linked: ${holder} refers to ${l.id} ("${l.title}"), but in this project ${l.id} is called "${t.title}". Check that it is the same sampling plan.`);
        break;
      }
      case "sampling-point":
        if (!project.sampling.plans.some((p) => p.points.some((x) => x.id === l.id))) lines.push(`Not linked: ${holder} refers to sampling point ${l.id}, which is not in any sampling plan of this project.`);
        break;
      case "excipient":
        if (!excipientAssessments(project).some((a) => a.id === l.id)) lines.push(`Not linked: ${holder} refers to the excipient assessment ${l.id}, which is not in this project.`);
        break;
      case "gap-register":
        if (!sameProject) gapIds.push(l.id);
        break;
      case "custom-unit":
        break; // carried with the file and added when missing (see "also added")
    }
  }
  if (gapIds.length)
    lines.push(`Not linked: ${holder} cites ${gapIds.length} gap register number${gapIds.length === 1 ? "" : "s"} (${gapIds.slice(0, 6).join(", ")}${gapIds.length > 6 ? ", ..." : ""}) from the project "${file.from.projectTitle}". Gap register numbers can differ between projects, so check them against this project's gap register.`);
  return lines;
}

/**
 * Puts the document of the file into the project. Pure apart from the version it saves first when it replaces something. `choice` is the
 * person's decision (nothing is preselected in the app). Throws Error with a plain message when the choice cannot be done; the project is
 * then unchanged.
 */
export async function importDocumentInto(project: Project, file: DocumentFile, choice: DocumentChoice, actor: Actor): Promise<DocumentImportReport> {
  const word = DOC_WORDS[file.docType].one;
  const opts = documentImportOptions(project, file);
  let base = project;
  let savedVersion: string | undefined;
  if (choice.mode === "replace") {
    const bad = reasonProblem(choice.reason);
    if (bad) throw new Error(bad);
    if (file.docType !== "gap" && !opts.existing.some((d) => d.id === choice.targetId)) throw new Error(`Choose which ${word} is replaced.`);
    if (file.docType === "gap" && !opts.gapHasContent) throw new Error("This project's gap assessment is empty, so there is nothing to replace. Add it instead.");
    const note = `Saved before ${file.docType === "gap" ? "the gap assessment" : (opts.existing.find((d) => d.id === choice.targetId)?.label ?? word)} was replaced from a file. Reason: ${choice.reason.trim()}`;
    const saved = await saveVersion(project, actor, note);
    base = saved.project;
    savedVersion = saved.entry.label;
  } else if (file.docType === "gap" && !opts.canAdd) {
    throw new Error("This project already has a gap assessment. Replace it instead.");
  }

  // Sources the document cites: add the ones the project does not have. A source with the same id but different content is a different source,
  // so the document's references to it move to a new id.
  const alsoAdded: string[] = [];
  let payload: unknown = file.document;
  const sources = [...base.sources];
  const remap = new Map<string, string>();
  for (const s of file.sources) {
    const there = sources.find((x) => x.id === s.id);
    if (!there) {
      sources.push(s);
    } else if (there.label !== s.label || there.type !== s.type || there.date !== s.date) {
      let n = 2;
      const taken = new Set(sources.map((x) => x.id));
      while (taken.has(`${s.id}-${n}`)) n++;
      const id = `${s.id}-${n}`;
      remap.set(s.id, id);
      sources.push({ ...s, id });
    }
  }
  if (remap.size > 0) {
    const swap = (k: string | null, s: string) => (k === "sourceId" || k === "sourceIds" ? (remap.get(s) ?? s) : s);
    payload = mapStrings(payload, (s, k) => swap(k, s));
  }
  const addedSources = sources.length - base.sources.length;
  if (addedSources > 0) alsoAdded.push(`${addedSources} source${addedSources === 1 ? "" : "s"} the document cites`);

  let next: Project = { ...base, sources };

  // Custom unit operations the document uses.
  const unitsToAdd = file.customUnits.filter((u) => !next.custom.unitOperations.some((x) => x.key === u.key));
  if (unitsToAdd.length) {
    next = { ...next, custom: { ...next.custom, unitOperations: [...next.custom.unitOperations, ...unitsToAdd] } };
    alsoAdded.push(`custom unit operation${unitsToAdd.length === 1 ? "" : "s"} ${unitsToAdd.map((u) => u.label).join(", ")}`);
  }

  let summary: string;
  if (file.docType === "gap") {
    const part = payload as GapPart;
    const kept = next.custom;
    next = { ...next };
    for (const k of GAP_KEYS) {
      if (part[k] === undefined) delete (next as unknown as Record<string, unknown>)[k];
      else (next as unknown as Record<string, unknown>)[k] = part[k];
    }
    // Custom units the project had (a sampling plan or TRD may use them) stay unless the file defines the same key.
    const theirs = next.custom;
    next = {
      ...next,
      custom: {
        unitOperations: [...theirs.unitOperations, ...kept.unitOperations.filter((u) => !theirs.unitOperations.some((x) => x.key === u.key))],
        items: [...theirs.items, ...kept.items.filter((i) => !theirs.items.some((x) => x.uo === i.uo && x.coll === i.coll && x.key === i.key))],
      },
    };
    summary = choice.mode === "replace" ? "Replaced the gap assessment" : "Added the gap assessment";
  } else {
    const lists = LISTS[file.docType];
    const list = lists.get(next);
    const doc = payload as ListDoc;
    if (choice.mode === "replace") {
      const targetId = choice.targetId!;
      // The replacement takes the replaced document's id, so documents that refer to it keep their link.
      const renamed = doc.id === targetId ? doc : mapStrings(doc, (s) => (s === doc.id ? targetId : s));
      const at = list.findIndex((d) => d.id === targetId);
      next = lists.set(next, list.map((d, i) => (i === at ? (renamed as ListDoc) : d)));
      summary = `Replaced ${targetId} with "${doc.title}"`;
    } else {
      const taken = new Set(list.map((d) => d.id));
      const id = taken.has(doc.id) ? nextIdLike(doc.id, taken) : doc.id;
      const placed = id === doc.id ? doc : mapStrings(doc, (s) => (s === doc.id ? id : s));
      next = lists.set(next, [...list, placed as ListDoc]);
      summary = `Added ${word} ${id}: ${doc.title}${id !== doc.id ? ` (it was ${doc.id} in the file; the project already had a ${doc.id})` : ""}`;
    }
  }

  const notLinked = checkLinks(file, next);
  const detail = [`${summary}, from a file made in the project "${file.from.projectTitle}"`, choice.mode === "replace" ? `Reason: ${choice.reason.trim()}` : "", ...notLinked].filter(Boolean).join(". ");
  next = {
    ...next,
    changeLog: [
      ...next.changeLog,
      {
        at: actor.at,
        by: actor.name,
        action: choice.mode === "replace" ? "document_replace" : "document_import",
        path: file.docType,
        detail,
        after: { document: file.name, notLinked },
      },
    ],
  };
  return { project: next, summary, alsoAdded, notLinked, ...(savedVersion ? { savedVersion } : {}) };
}

/** A new project that holds only the document of the file. Nothing else is invented: every other part is empty. */
export async function projectFromDocumentFile(file: DocumentFile, actor: Actor, listedTitles: readonly string[] = []): Promise<DocumentImportReport> {
  let title = `${file.from.projectTitle} (${DOC_WORDS[file.docType].one} only)`;
  let n = 2;
  const used = new Set(listedTitles.map((t) => t.trim().toLowerCase()));
  const base = title;
  while (used.has(title.trim().toLowerCase())) title = `${base} (${n++})`;
  const empty = emptyProject({ title, actor, contentRefs: file.contentRefs });
  const r = await importDocumentInto(empty, file, { mode: "add" }, actor);
  return r;
}

// ------------------------------------------------------------------ replacing a whole project

export interface ProjectReplacement {
  project: Project;
  savedVersion: string;
  /** What the project held before and after, in plain words. */
  before: string;
  after: string;
}

/**
 * Replaces the contents of `existing` with the project of a file. The project keeps its own id, name and history; the state it had is saved
 * as a version first (with the reason in its note), so opening that version brings everything back. Throws Error (plain message) when the
 * reason is missing or the version cannot be saved (the history is full); the project is then unchanged.
 */
export async function replaceProjectFromFile(existing: Project, incoming: Project, actor: Actor, reason: string, fileName: string): Promise<ProjectReplacement> {
  const bad = reasonProblem(reason);
  if (bad) throw new Error(bad);
  const saved = await saveVersion(existing, actor, `Saved before the project was replaced from the file ${fileName}. Reason: ${reason.trim()}`);
  const before = holdsText(holdsOf(existing));
  const after = holdsText(holdsOf(incoming));
  const { versionHistory: _fileHistory, ...content } = incoming; // eslint-disable-line @typescript-eslint/no-unused-vars
  const project: Project = {
    ...content,
    // The project keeps what makes it THIS project: its id, name and who made it, and the history that holds the way back.
    meta: { ...incoming.meta, id: existing.meta.id, title: existing.meta.title, createdAt: existing.meta.createdAt, createdBy: existing.meta.createdBy },
    ...(saved.project.versionHistory ? { versionHistory: saved.project.versionHistory } : {}),
    changeLog: [
      ...incoming.changeLog,
      {
        at: actor.at,
        by: actor.name,
        action: "project_replace",
        path: "project",
        detail: `Replaced from the file ${fileName}. It held ${after}; the project held ${before}. Saved as ${saved.entry.label} first. Reason: ${reason.trim()}`,
        before: { held: before },
        after: { held: after },
      },
    ],
  };
  return { project, savedVersion: saved.entry.label, before, after };
}
