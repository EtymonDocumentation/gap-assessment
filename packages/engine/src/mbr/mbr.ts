import {
  mbrRecordSchema,
  MBR_CHOICE_LABEL,
  MBR_SAMPLE_MOMENTS,
  UNIT_OP_CUSTOM_STEP,
  UNIT_OP_NONE,
  type Actor,
  type ChangeEvent,
  type MbrBlock,
  type MbrChoice,
  type MbrLibraryBlock,
  type MbrParamRow,
  type MbrSampleMoment,
  type MbrRecord,
  type MbrSampleRow,
  type MbrSplit,
  type MbrStep,
  type MbrSection,
  type MbrTimeLimit,
  type MbrTrdRef,
  type PlanHold,
  type Project,
  type SamplingPlan,
  type SamplingPoint,
  type TrdDocument,
  type TrdItem,
} from "@gap/process-model";
import { effectiveField } from "../trd/trd";
import { trdOpenItemsFor, type TrdTemplateFor } from "../trd/trd-document";
import { resolveTrdValue, trdValueDiffers } from "./mbr-values";
import { blockVersion } from "./mbr-library";

/*
 * The editable master batch record. Every edit returns a new project and adds one change-log event with the old value kept (GMP: a
 * reviewer must be able to see what a batch record draft said before it was changed, and by whom).
 *
 * Rules these functions keep (see process-model mbr.ts for the shapes):
 *  - NO DEFAULTS. A parameter row's choice is never preselected; an absent choice reads "not decided". A TRD value that the site does not
 *    hold is shown as "value not held by the site" and is never filled in.
 *  - NOTHING BLOCKS. Comparisons and open items are information. No function here refuses an edit because of a comparison.
 *  - The TRD value and the sampling plan stay the records of truth. A row keeps a copy; a changed source shows a notice and an Update
 *    button, and only that click (one logged edit) changes the copy.
 *  - Step numbers are computed from the order (numberSteps); a cross-reference is the id of a step inside the step text.
 */

export class MbrError extends Error {}

type Ev = Omit<ChangeEvent, "at" | "by">;
type Prefix = "SC" | "BL" | "ST" | "R";
const WIDTH: Record<Prefix, number> = { SC: 2, BL: 3, ST: 4, R: 4 };

const text = (v: string | undefined | null) => (v ?? "").trim();
const clean = <T extends object>(o: T): T => {
  for (const k of Object.keys(o)) if ((o as Record<string, unknown>)[k] === undefined) delete (o as Record<string, unknown>)[k];
  return o;
};

function log(project: Project, actor: Actor, ev: Ev): void {
  project.changeLog.push({ at: actor.at, by: actor.name, ...ev });
}

function recOf(project: Project, id: string): MbrRecord {
  const r = project.mbr.records.find((x) => x.id === id);
  if (!r) throw new MbrError(`Batch record ${id} does not exist`);
  return r;
}

function assertValid(r: MbrRecord): void {
  const res = mbrRecordSchema.safeParse(r);
  if (!res.success) throw new MbrError(res.error.issues[0]?.message ?? "The batch record is not valid");
}

// ------------------------------------------------------------------ ids

/**
 * Hands out ids that were never used in the record. An id that survives only in the change log (a removed block, step or row) still
 * counts as taken, so a cross-reference to a removed step can never point at a new, different step later.
 */
export type IdIssuer = (p: Prefix) => string;

function issuerFor(project: Project, rec: MbrRecord | undefined, recordId: string): IdIssuer {
  const max: Record<Prefix, number> = { SC: 0, BL: 0, ST: 0, R: 0 };
  const take = (id: string) => {
    const m = /^(SC|BL|ST|R)-(\d+)$/.exec(id);
    if (m) max[m[1] as Prefix] = Math.max(max[m[1] as Prefix], Number(m[2]));
  };
  if (rec) {
    // A sampling step parked by a split is not in any block, yet its id is still the record's: a new step must never reuse it.
    rec.split?.moved?.forEach((m) => take(m.step.id));
    for (const s of rec.sections) {
      take(s.id);
      for (const b of s.blocks) {
        take(b.id);
        b.steps.forEach((x) => take(x.id));
        b.params.forEach((x) => take(x.id));
        b.samples.forEach((x) => take(x.id));
        for (const t of b.timeLimits) {
          take(t.id);
          t.targets.forEach((g) => take(g.id));
        }
      }
    }
  }
  for (const ev of project.changeLog) {
    if (!ev.action.startsWith("mbr_")) continue;
    const parts = (ev.path ?? "").split(".");
    if (parts[0] !== "mbr" || parts[1] !== recordId) continue;
    parts.slice(2).forEach(take);
    for (const side of [ev.before, ev.after]) {
      if (side === undefined) continue;
      for (const m of JSON.stringify(side).matchAll(/"((?:SC|BL|ST|R)-\d+)"/g)) take(m[1]!);
    }
  }
  return (p) => {
    max[p] += 1;
    return `${p}-${String(max[p]).padStart(WIDTH[p], "0")}`;
  };
}

function nextRecordId(project: Project): string {
  let max = 0;
  const take = (id: string) => {
    const m = /^MBR-(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  };
  project.mbr.records.forEach((r) => take(r.id));
  for (const ev of project.changeLog) {
    const parts = (ev.path ?? "").split(".");
    if (parts[0] === "mbr") take(parts[1] ?? "");
  }
  return `MBR-${String(max + 1).padStart(3, "0")}`;
}

/** Runs one edit on a copy of the project; an edit that returns nothing leaves the project as it was. */
function mutate(project: Project, recordId: string, actor: Actor, fn: (rec: MbrRecord, ids: IdIssuer) => Ev | undefined): Project {
  const next = structuredClone(project);
  const rec = recOf(next, recordId);
  const ev = fn(rec, issuerFor(next, rec, recordId));
  if (!ev) return project;
  const note = keepSplitValid(rec);
  if (note) ev.detail = `${ev.detail} (${note})`;
  rec.updatedAt = actor.at;
  assertValid(rec);
  log(next, actor, ev);
  return next;
}

// ------------------------------------------------------------------ lookups

function sectionOf(rec: MbrRecord, id: string): MbrSection {
  const s = rec.sections.find((x) => x.id === id);
  if (!s) throw new MbrError(`Section ${id} is not in ${rec.id}`);
  return s;
}

function blockLoc(rec: MbrRecord, blockId: string): { section: MbrSection; block: MbrBlock; index: number } {
  for (const section of rec.sections) {
    const index = section.blocks.findIndex((b) => b.id === blockId);
    if (index >= 0) return { section, block: section.blocks[index]!, index };
  }
  throw new MbrError(`Block ${blockId} is not in ${rec.id}`);
}

const rowPath = (rec: MbrRecord, section: MbrSection, block: MbrBlock, rowId?: string) => ["mbr", rec.id, section.id, block.id, ...(rowId ? [rowId] : [])].join(".");

const trdOf = (project: Project, rec: MbrRecord): TrdDocument | undefined => (rec.trdId ? project.trd.documents.find((d) => d.id === rec.trdId) : undefined);
const planOf = (project: Project, rec: MbrRecord): SamplingPlan | undefined => (rec.planId ? project.sampling.plans.find((p) => p.id === rec.planId) : undefined);

// ------------------------------------------------------------------ numbering and cross-references

const REF = /\[\[step:(ST-\d+)\]\]/g;

/** Step numbers of a record ("9.14": section 9, fourteenth step of that section). Computed from the order, never stored. */
export function numberSteps(rec: MbrRecord): Map<string, string> {
  const out = new Map<string, string>();
  rec.sections.forEach((s, si) => {
    let n = 0;
    for (const b of s.blocks) for (const st of b.steps) out.set(st.id, `${si + 1}.${++n}`);
  });
  return out;
}

/** The number of a section (1-based position). */
export const sectionNumber = (rec: MbrRecord, sectionId: string): number => rec.sections.findIndex((s) => s.id === sectionId) + 1;

export const REMOVED_STEP = "(Step reference removed)";

/** Step text with its cross-references written as "(Step 9.14)". A reference to a step that is gone reads "(Step reference removed)". */
export function renderStepText(t: string, numbers: ReadonlyMap<string, string>): string {
  return t.replace(REF, (_m, id: string) => (numbers.has(id) ? `(Step ${numbers.get(id)})` : REMOVED_STEP));
}

/** Ids of the steps a text refers to. */
export const stepRefsIn = (t: string): string[] => [...t.matchAll(REF)].map((m) => m[1]!);

export const stepRefToken = (stepId: string) => `[[step:${stepId}]]`;

/** The number of a step as text, or a note that the step is gone (for step ranges of time-limit targets). */
export const stepNumberText = (numbers: ReadonlyMap<string, string>, id: string | undefined): string => (id ? (numbers.get(id) ? `Step ${numbers.get(id)}` : "step removed") : "");

/** References whose target step no longer exists (information for the open-items panel). */
export function brokenReferences(rec: MbrRecord): { sectionId: string; blockId: string; stepId: string; text: string }[] {
  const all = new Set(rec.sections.flatMap((s) => s.blocks.flatMap((b) => b.steps.map((x) => x.id))));
  const out: { sectionId: string; blockId: string; stepId: string; text: string }[] = [];
  for (const s of rec.sections) for (const b of s.blocks) for (const st of b.steps) if (stepRefsIn(st.text).some((id) => !all.has(id))) out.push({ sectionId: s.id, blockId: b.id, stepId: st.id, text: st.text });
  return out;
}

// ------------------------------------------------------------------ sample rows from the sampling plan

/** The live shape of a sample row, as the sampling plan says it now. `hour` holds the moment in process words (see sampleMomentOf). */
export type SampleFields = Pick<MbrSampleRow, "test" | "step" | "quantity" | "container" | "storage" | "hour" | "hold">;

/**
 * The moment in the process a sample is taken, in process words ("Beginning of aseptic filling", "After 30 h hold"). A batch record is
 * read at the bench, where nobody knows what "116 h" on the plan's flow figure means, so the hour on the figure is NOT printed here.
 * The author's own timing note wins (it can name the exact moment); otherwise the words come from the timing choice and the step.
 * Nothing is guessed: no timing choice and no note leaves the cell empty.
 */
export function sampleMomentOf(p: SamplingPoint, step: string | undefined, hold: string | undefined): string | undefined {
  const note = text(p.timing.note);
  if (note) return note;
  const o = p.timing.options[0];
  if (!o) return undefined;
  const at = step ? step.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase()) : undefined;
  if (hold) {
    if (o === "beginning") return `Start of hold (${hold})`;
    if (o === "end") return `End of hold (${hold})`;
    return `During hold (${hold})`;
  }
  const where = at ? ` ${at}` : "";
  switch (o) {
    case "beginning": return `Beginning of${where || " the run"}`;
    case "middle": return `Middle of${where || " the run"}`;
    case "end": return `End of${where || " the run"}`;
    case "after_stoppage": return `After a line stop${at ? ` in ${at}` : ""}`;
    case "after_intervention": return `After an intervention${at ? ` in ${at}` : ""}`;
    case "interval": return `At defined intervals${at ? ` during ${at}` : ""}`;
    case "other": return text(p.timing.other) || undefined;
    default: return undefined;
  }
}

export function sampleFieldsOf(plan: SamplingPlan, p: SamplingPoint): SampleFields {
  const step = p.flow ? plan.steps.find((s) => s.id === p.flow!.stepId)?.label : undefined;
  const hold = p.flow?.holdId ? (plan.holds ?? []).find((h) => h.id === p.flow!.holdId)?.label : undefined;
  // "2 x 10 mL": a sample is often a set of identical containers (the sample and its backup), and the batch record must tell the
  // sampler how many to fill, not only how much one holds.
  const per = p.quantity ? `${p.quantity.value} ${p.quantity.unit}` : undefined;
  const q = per && (p.containerUnitsPerSample ?? 1) > 1 ? `${p.containerUnitsPerSample} × ${per}` : per;
  return clean({
    test: text(p.attribute) || text(p.typeLabel) || p.type || p.id,
    step,
    quantity: q,
    container: text(p.container) || undefined,
    storage: text(p.storageCondition) || undefined,
    hour: sampleMomentOf(p, step, hold),
    hold,
  });
}

const SAMPLE_KEYS = ["test", "step", "quantity", "container", "storage", "hour", "hold"] as const;

/** What differs between a sample row and the plan point it came from. Empty list: the row says what the plan says. */
export function sampleDiff(row: MbrSampleRow, plan: SamplingPlan | undefined): { missing: boolean; keys: (typeof SAMPLE_KEYS)[number][] } {
  const point = plan?.points.find((p) => p.id === row.pointId);
  if (!plan || !point) return { missing: true, keys: [] };
  const live = sampleFieldsOf(plan, point);
  return { missing: false, keys: SAMPLE_KEYS.filter((k) => (row[k] ?? "") !== (live[k] ?? "")) };
}

/** Whether a block's sample types take a plan point: "*" takes every point, otherwise a type word must appear in what the point tests. */
function sampleTypeFits(p: SamplingPoint, sampleTypes: readonly string[]): boolean {
  if (sampleTypes.length === 0) return false;
  if (sampleTypes.includes("*")) return true;
  const what = `${p.attribute} ${p.typeLabel ?? ""} ${p.type ?? ""}`.toLowerCase();
  return sampleTypes.some((w) => what.includes(w.toLowerCase()));
}

/** Plan points that fit a block: those on the section's unit operation, narrowed by the block's sample types ("*" = all of them). */
export function candidateSamplePoints(plan: SamplingPlan | undefined, unitOp: string | undefined, sampleTypes: readonly string[]): SamplingPoint[] {
  if (!plan || !unitOp || sampleTypes.length === 0) return [];
  return plan.points.filter((p) => p.unitOp === unitOp && sampleTypeFits(p, sampleTypes));
}

function sampleRow(plan: SamplingPlan, p: SamplingPoint, id: string): MbrSampleRow {
  return { id, planId: plan.id, pointId: p.id, ...sampleFieldsOf(plan, p) };
}

// ------------------------------------------------------------------ sampling steps at their moment

/**
 * The moment of a plan point as a key a block can have a place for. A point inside a hold reads as the start, the end or "during" the hold;
 * otherwise the timing choice names it. No timing choice (or "other") gives no key: the sample then has no place and shows as an open item,
 * because nothing is guessed.
 */
export function sampleMomentKey(p: SamplingPoint): MbrSampleMoment | undefined {
  const o = p.timing.options[0];
  if (!o) return undefined;
  if (p.flow?.holdId) return o === "beginning" ? "hold_start" : o === "end" ? "hold_end" : o === "other" ? undefined : "hold_during";
  return (MBR_SAMPLE_MOMENTS as readonly string[]).includes(o) ? (o as MbrSampleMoment) : undefined;
}

/**
 * The sample numbers a step tells the person to take: those a generated sampling step is placed for, and, for a hand-written step, those its
 * text names with a taking verb ("Take samples SP-005 and SP-006 ..."). A step that says a sample is "not taken here", or only checks one,
 * does not take it. The sampling plan's method for each of these points (flush, first-draw discard, where the liquid goes) is printed at the step.
 */
export function sampleIdsTakenAt(step: { text: string; placedFor?: { points: readonly string[] } }): string[] {
  if (step.placedFor?.points.length) return [...step.placedFor.points];
  if (/not taken here/i.test(step.text)) return [];
  const out: string[] = [];
  // "Take sample SP-021 ...", "Take samples SP-005 (top) and SP-006 (bottom)", "Take the stability syringes SP-016 (...) and the end-of-challenge syringes SP-017".
  // The taking verb must come right before the sample number, so a step that only mentions a number ("the end sample is SP-007") does not take it.
  const lead = /\b(?:take|draw|collect)\s+(?:the\s+|a\s+)?(?:[\w-]+\s+){0,3}?(?:samples?|syringes)\s+(SP-\d{3,})/gi;
  const more = /^(?:\s*\([^)]*\))?\s*(?:,|and|to)\s*(?:the\s+)?(?:[\w-]+\s+){0,3}?(?:(?:samples?|syringes)\s+)?(SP-\d{3,})/i;
  for (let m = lead.exec(step.text); m; m = lead.exec(step.text)) {
    out.push(m[1]!);
    let rest = step.text.slice(m.index + m[0].length);
    for (let n = more.exec(rest); n; n = more.exec(rest)) {
      out.push(n[1]!);
      rest = rest.slice(n[0].length);
    }
  }
  return [...new Set(out)];
}

/** "sample SP-001" or "samples SP-001, SP-002": how a placed sampling step names its sample numbers. */
const samplesWords = (points: readonly string[]) => `sample${points.length === 1 ? "" : "s"} ${points.join(", ")}`;

/**
 * Puts a sampling step into the blocks of a section at the place each block names for the moment (its `sampleSlots`), for the sample rows
 * the section holds. A batch record is worked step by step: a sample due at the start of mixing is taken at that step, not in a table step
 * after the mixing is over. Steps are only added where the plan has samples of that moment. `libs` lines up with `section.blocks`.
 */
export function placeSampleSteps(section: MbrSection, libs: readonly (MbrLibraryBlock | undefined)[], plan: SamplingPlan | undefined, ids: IdIssuer, only?: ReadonlySet<string>): void {
  if (!plan) return;
  const byMoment = new Map<string, string[]>();
  for (const b of section.blocks) {
    for (const r of b.samples) {
      const pt = plan.points.find((p) => p.id === r.pointId);
      const key = pt ? sampleMomentKey(pt) : undefined;
      if (key) byMoment.set(key, [...(byMoment.get(key) ?? []), r.pointId]);
    }
  }
  if (byMoment.size === 0) return;
  section.blocks.forEach((block, i) => {
    const slots = libs[i]?.sampleSlots;
    if (!slots || (only && !only.has(block.id))) return;
    // Latest place first, and for one place the last-written slot first, so the steps end up in the order the slots are written.
    const order = slots.map((s, n) => ({ s, n })).sort((a, b) => b.s.afterStep - a.s.afterStep || b.n - a.n);
    for (const { s } of order) {
      const points = byMoment.get(s.moment);
      if (!points?.length) continue;
      const at = Math.max(0, Math.min(s.afterStep, block.steps.length));
      block.steps.splice(at, 0, { id: ids("ST"), text: s.text.replace("{samples}", samplesWords(points)), placedFor: { moment: s.moment, points: [...points] } });
    }
  });
}

/**
 * Sample rows no step of their section names (by the point number): nobody is told when to take them. `onEntries` holds the point numbers
 * that a split record prints on its hold entries (see holdEntryInfo): those samples are told there and are not open.
 */
export function unplacedSamples(section: MbrSection, onEntries: ReadonlySet<string> = new Set()): { blockId: string; rowId: string; pointId: string; test: string }[] {
  const texts = section.blocks.flatMap((b) => b.steps.map((s) => s.text));
  const out: { blockId: string; rowId: string; pointId: string; test: string }[] = [];
  for (const b of section.blocks) for (const r of b.samples) if (!onEntries.has(r.pointId) && !texts.some((t) => new RegExp(`(^|[^\\w-])${r.pointId}(?![\\w-])`).test(t))) out.push({ blockId: b.id, rowId: r.id, pointId: r.pointId, test: r.test });
  return out;
}

// ------------------------------------------------------------------ building blocks from the library

export interface BlockContext {
  unitOp?: string;
  trd?: TrdDocument;
  plan?: SamplingPlan;
  at: string;
}

function trdRowFor(ctx: BlockContext, collection: MbrTrdRef["collection"], itemKey: string, field: string): MbrTrdRef | undefined {
  if (!ctx.trd || !ctx.unitOp) return undefined;
  return resolveTrdValue(ctx.trd, ctx.unitOp, collection, itemKey, field, ctx.at);
}

/** A block instance from a library block: its own copy of the text, rows for the parameters it pulls, sample rows from the plan. */
export function instantiateBlock(lib: MbrLibraryBlock, ids: IdIssuer, ctx: BlockContext): MbrBlock {
  return clean({
    id: ids("BL"),
    libraryId: lib.id,
    libraryVersion: lib.version,
    title: lib.title,
    steps: lib.steps.map((t) => ({ id: ids("ST"), text: t })),
    params: lib.params.map((p) => clean({ id: ids("R"), key: p.key, label: p.label, trd: trdRowFor(ctx, p.collection, p.itemKey, p.field) })),
    samples: candidateSamplePoints(ctx.plan, ctx.unitOp, lib.sampleTypes).map((pt) => sampleRow(ctx.plan!, pt, ids("R"))),
    timeLimits: lib.timeLimits.map((t) => {
      const trd = trdRowFor(ctx, t.collection, t.itemKey, t.field);
      return clean({ id: ids("R"), key: t.key, label: t.label, trd, value: trd && trd.status === "established" ? trd.text : undefined, unit: trd && trd.status === "established" ? trd.unit : undefined, targets: [] });
    }),
    cmoFields: [...lib.cmoFields],
    note: lib.note,
    forms: lib.forms ? structuredClone(lib.forms) : undefined,
  });
}

export interface BlockProposal {
  block: MbrLibraryBlock;
  /** Why it is offered, in words. */
  reason: string;
  /** Ticked in the start form. Only an offer: the author confirms. */
  ticked: boolean;
}

/**
 * The blocks offered for one unit operation. A block is ticked only when a source the author chose backs it: the TRD record holds a
 * parameter the block pulls, or the sampling plan has sample points for it. With a blank start nothing is ticked.
 */
export function proposeBlocks(library: readonly MbrLibraryBlock[], unitOp: string | undefined, trd: TrdDocument | undefined, plan: SamplingPlan | undefined): BlockProposal[] {
  const here = library.filter((b) => b.unitOps.length === 0 || (unitOp !== undefined && b.unitOps.includes(unitOp)));
  const step = trd?.steps.find((s) => s.key === unitOp);
  return here.map((block) => {
    const trdHits = step ? [...block.params, ...block.timeLimits].filter((p) => step.items.some((i) => i.collection === p.collection && i.key === p.itemKey)).length : 0;
    const sampleHits = candidateSamplePoints(plan, unitOp, block.sampleTypes).length;
    const parts = [trdHits ? `the TRD holds ${trdHits} of its values` : "", sampleHits ? `the sampling plan has ${sampleHits} sample point${sampleHits === 1 ? "" : "s"} here` : ""].filter(Boolean);
    return { block, reason: parts.length ? `Offered because ${parts.join(" and ")}.` : "Library block for this unit operation.", ticked: parts.length > 0 };
  });
}

// ------------------------------------------------------------------ records

export interface NewSectionSpec {
  unitOp?: string;
  title: string;
  /** Library blocks to place in the section, in order. */
  blocks: MbrLibraryBlock[];
}

export interface NewMbrInput {
  title: string;
  docRef?: string;
  trdId?: string;
  planId?: string;
  sections: NewSectionSpec[];
}

export function createMbr(project: Project, input: NewMbrInput, actor: Actor): { project: Project; recordId: string } {
  const title = text(input.title);
  if (!title) throw new MbrError("The batch record needs a title");
  const next = structuredClone(project);
  const trd = input.trdId ? next.trd.documents.find((d) => d.id === input.trdId) : undefined;
  if (input.trdId && !trd) throw new MbrError(`TRD ${input.trdId} does not exist`);
  const plan = input.planId ? next.sampling.plans.find((p) => p.id === input.planId) : undefined;
  if (input.planId && !plan) throw new MbrError(`Sampling plan ${input.planId} does not exist`);
  const id = nextRecordId(next);
  const rec: MbrRecord = clean({ id, title, status: "draft" as const, docRef: text(input.docRef) || undefined, trdId: input.trdId, planId: input.planId, sections: [], createdAt: actor.at, updatedAt: actor.at });
  const ids = issuerFor(next, rec, id);
  for (const sp of input.sections) {
    const section = clean({
      id: ids("SC"),
      unitOp: sp.unitOp,
      title: text(sp.title) || "Section",
      blocks: sp.blocks.map((lib) => instantiateBlock(lib, ids, { unitOp: sp.unitOp, trd, plan, at: actor.at })),
    });
    placeSampleSteps(section, sp.blocks, plan, ids);
    rec.sections.push(clean(section));
  }
  assertValid(rec);
  next.mbr.records.push(rec);
  const blocks = rec.sections.reduce((n, s) => n + s.blocks.length, 0);
  log(next, actor, { action: "mbr_add", path: `mbr.${id}`, detail: `Batch record ${id} added: ${title} (${rec.sections.length} sections, ${blocks} blocks)`, after: clean({ title, docRef: rec.docRef }) });
  return { project: next, recordId: id };
}

export interface MbrPatch {
  title?: string;
  docRef?: string;
  version?: string;
  purpose?: string;
}

export function updateMbr(project: Project, id: string, patch: MbrPatch, actor: Actor): Project {
  return mutate(project, id, actor, (rec) => {
    const before: Record<string, string | undefined> = {};
    const after: Record<string, string | undefined> = {};
    for (const k of ["title", "docRef", "version", "purpose"] as const) {
      if (patch[k] === undefined) continue;
      const v = text(patch[k]) || undefined;
      if (k === "title" && !v) throw new MbrError("The batch record needs a title");
      if ((rec[k] ?? undefined) === v) continue;
      before[k] = rec[k];
      after[k] = v;
      if (v === undefined) delete rec[k];
      else rec[k] = v;
    }
    if (Object.keys(after).length === 0) return undefined;
    return { action: "mbr_update", path: `mbr.${rec.id}`, detail: `Batch record ${rec.id} edited`, before, after };
  });
}

/**
 * Switch PPQ-only items back on ("Include anyway") or off again. Only the list of ids changes: the items themselves are never deleted, so
 * a change of project stage never loses what the author wrote.
 */
export function setIncludeAnyway(project: Project, id: string, itemIds: string[], on: boolean, actor: Actor): Project {
  return mutate(project, id, actor, (rec) => {
    const known = new Set(rec.sections.flatMap((s) => s.blocks.flatMap((b) => [...b.steps.map((x) => x.id), ...b.params.map((x) => x.id), ...b.samples.map((x) => x.id)])));
    const bad = itemIds.find((x) => !known.has(x));
    if (bad) throw new MbrError(`${bad} is not an item of this batch record`);
    const cur = new Set(rec.includeAnyway ?? []);
    const before = [...cur];
    for (const x of itemIds) {
      if (on) cur.add(x);
      else cur.delete(x);
    }
    if (cur.size === before.length && before.every((x) => cur.has(x))) return undefined;
    if (cur.size) rec.includeAnyway = [...cur];
    else delete rec.includeAnyway;
    return { action: "mbr_update", path: `mbr.${rec.id}.includeAnyway`, detail: `${on ? "Included anyway" : "Left out again"}: ${itemIds.join(", ")}`, before: { includeAnyway: before.join(", ") }, after: { includeAnyway: [...cur].join(", ") } };
  });
}

export function deleteMbr(project: Project, id: string, actor: Actor): Project {
  const next = structuredClone(project);
  const rec = recOf(next, id);
  next.mbr.records = next.mbr.records.filter((r) => r.id !== id);
  log(next, actor, { action: "mbr_remove", path: `mbr.${id}`, detail: `Batch record ${id} removed: ${rec.title}`, before: { title: rec.title, docRef: rec.docRef } });
  return next;
}

// ------------------------------------------------------------------ sections

export function addSection(project: Project, recordId: string, input: { unitOp?: string; title: string }, actor: Actor, index?: number): { project: Project; sectionId: string } {
  let sectionId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const title = text(input.title);
    if (!title) throw new MbrError("The section needs a title");
    sectionId = ids("SC");
    const at = index === undefined ? rec.sections.length : Math.max(0, Math.min(index, rec.sections.length));
    rec.sections.splice(at, 0, clean({ id: sectionId, unitOp: input.unitOp, title, blocks: [] }));
    return { action: "mbr_section_add", path: `mbr.${rec.id}.${sectionId}`, detail: `Section "${title}" added to ${rec.id}`, after: { title } };
  });
  return { project: out, sectionId };
}

export function updateSection(project: Project, recordId: string, sectionId: string, patch: { title?: string }, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const s = sectionOf(rec, sectionId);
    const title = text(patch.title);
    if (!title || title === s.title) return undefined;
    const before = s.title;
    s.title = title;
    return { action: "mbr_section_update", path: `mbr.${rec.id}.${s.id}`, detail: `Section renamed in ${rec.id}`, before: { title: before }, after: { title } };
  });
}

export function moveSection(project: Project, recordId: string, sectionId: string, delta: -1 | 1, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const i = rec.sections.findIndex((s) => s.id === sectionId);
    if (i < 0) throw new MbrError(`Section ${sectionId} is not in ${rec.id}`);
    const j = i + delta;
    if (j < 0 || j >= rec.sections.length) return undefined;
    const [s] = rec.sections.splice(i, 1);
    rec.sections.splice(j, 0, s!);
    return { action: "mbr_section_move", path: `mbr.${rec.id}.${s!.id}`, detail: `Section "${s!.title}" moved ${delta < 0 ? "up" : "down"} in ${rec.id}` };
  });
}

export function removeSection(project: Project, recordId: string, sectionId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const s = sectionOf(rec, sectionId);
    rec.sections = rec.sections.filter((x) => x.id !== sectionId);
    return { action: "mbr_section_remove", path: `mbr.${rec.id}.${s.id}`, detail: `Section "${s.title}" removed from ${rec.id} (with ${s.blocks.length} blocks)`, before: { title: s.title, blocks: s.blocks } };
  });
}

// ------------------------------------------------------------------ split into two parts

/*
 * A record can be split in two parts at one point between two sections (Part 1 = compounding / mixing side, Part 2 = filling side) because
 * the product waits in a hold between them and the two parts are issued and signed as two documents (PDA TR 65 describes a record split
 * in a mixing part and a filling part with a defined hold start and hold end entry; it gives no numbers and neither does this code).
 * The record stays ONE record: section and step numbers run on across the parts, so "(Step 7.3)" means the same step wherever it is read,
 * and the TRD links, notices and time limits are shared. The tool never splits by itself: mbrHoldSuggestions only points at a hold of the
 * sampling plan for the author to consider.
 */

export type MbrPart = 1 | 2;

/** Index of the last section of Part 1, or -1 for an unsplit record. */
export function splitIndex(rec: MbrRecord): number {
  return rec.split ? rec.sections.findIndex((s) => s.id === rec.split!.afterSectionId) : -1;
}

/** The sections of a part. An unsplit record has only Part 1 and it is the whole record. */
export function sectionsOfPart(rec: MbrRecord, part: MbrPart): MbrSection[] {
  const at = splitIndex(rec);
  if (at < 0) return part === 1 ? rec.sections : [];
  return part === 1 ? rec.sections.slice(0, at + 1) : rec.sections.slice(at + 1);
}

/** A hold of the sampling plan that sits in the gap after a section: a place the author may want to split at. */
export interface MbrHoldSuggestion {
  afterSectionId: string;
  hold: PlanHold;
  stepLabel: string;
}

/**
 * Holds of the record's sampling plan that fall between two sections. A hold sits after a plan step (`afterStepId`); the gap after the
 * section whose unit operation is that step's is where it falls. Holds of a sub-process (the buffer preparation) are not a wait in the main
 * line and are left out; a custom plan step has no unit operation to match. This only POINTS at a gap: nothing is split or preselected.
 */
export function mbrHoldSuggestions(plan: SamplingPlan | undefined, rec: MbrRecord): MbrHoldSuggestion[] {
  if (!plan) return [];
  const out: MbrHoldSuggestion[] = [];
  rec.sections.forEach((s, i) => {
    if (i >= rec.sections.length - 1 || !s.unitOp) return;
    for (const hold of plan.holds ?? []) {
      const step = plan.steps.find((x) => x.id === hold.afterStepId);
      if (step && !step.subProcess && step.unitOp === s.unitOp) out.push({ afterSectionId: s.id, hold, stepLabel: step.label });
    }
  });
  return out;
}

/** What one hold entry prints: which edge of the hold it is and the plan samples taken there. */
export interface HoldEntry {
  edge: "start" | "end";
  /** Part the entry belongs to: the start closes Part 1, the end opens Part 2. */
  part: MbrPart;
  samples: MbrSampleRow[];
}

/** The steps of Part 2 in order, with their section and block: the choices for "The hold ends at step". */
export function partTwoSteps(rec: MbrRecord): { step: MbrStep; section: MbrSection; block: MbrBlock }[] {
  const cut = splitIndex(rec);
  if (cut < 0) return [];
  return rec.sections.flatMap((s, si) => (si > cut ? s.blocks.flatMap((b) => b.steps.map((step) => ({ step, section: s, block: b }))) : []));
}

export interface HoldEntryInfo {
  /** The plan hold the author named for the gap. Absent when none was named, or when the plan no longer has it (`holdMissing`). */
  hold?: PlanHold;
  holdMissing: boolean;
  /** The time limit row of the record the elapsed hold time is compared with. Absent: "no limit stated". */
  limit?: MbrTimeLimit;
  /** The step after which the hold-end entry sits (the author's choice). Absent: the author has not said, and the entry stays at the top of Part 2. */
  holdEndStepId?: string;
  entries: HoldEntry[];
}

/**
 * The content of the hold-start and hold-end entries of a split record. The samples are those of the sampling plan that sit in the named
 * hold at its start (Part 1 entry) and at its end (Part 2 entry); they are read from the sample rows the record already holds, so the plan
 * stays the record of truth. Nothing is guessed: no named hold gives entries without samples, and no limit row reads "no limit stated".
 */
export function holdEntryInfo(project: Project, rec: MbrRecord): HoldEntryInfo {
  const sp = rec.split;
  if (!sp) return { holdMissing: false, entries: [] };
  const plan = planOf(project, rec);
  const hold = sp.planHoldId ? (plan?.holds ?? []).find((h) => h.id === sp.planHoldId) : undefined;
  const rows = rec.sections.flatMap((s) => s.blocks.flatMap((b) => b.samples));
  const at = (moment: MbrSampleMoment) =>
    hold && plan
      ? rows.filter((r) => {
          const pt = plan.points.find((p) => p.id === r.pointId);
          return pt?.flow?.holdId === hold.id && sampleMomentKey(pt) === moment;
        })
      : [];
  const limit = sp.holdLimitId ? rec.sections.flatMap((s) => s.blocks.flatMap((b) => b.timeLimits)).find((t) => t.id === sp.holdLimitId) : undefined;
  return {
    ...(hold ? { hold } : {}),
    holdMissing: Boolean(sp.planHoldId && !hold),
    ...(limit ? { limit } : {}),
    ...(sp.holdEndStepId && partTwoSteps(rec).some((x) => x.step.id === sp.holdEndStepId) ? { holdEndStepId: sp.holdEndStepId } : {}),
    entries: [
      { edge: "start", part: 1, samples: at("hold_start") },
      { edge: "end", part: 2, samples: at("hold_end") },
    ],
  };
}

/**
 * Takes the hold-start and hold-end sampling steps of the named hold out of the process sections (they are told on the hold entries now).
 * A step that names samples of other holds too keeps those: only the numbers of this hold leave it. The original step is parked in
 * `split.moved` so that a merge puts the sections back exactly as they were.
 */
function takeHoldSteps(rec: MbrRecord, plan: SamplingPlan, holdId: string): NonNullable<MbrSplit["moved"]> {
  const inHold = new Set(plan.points.filter((p) => p.flow?.holdId === holdId).map((p) => p.id));
  const moved: NonNullable<MbrSplit["moved"]> = [];
  for (const s of rec.sections) for (const b of s.blocks) {
    for (let i = b.steps.length - 1; i >= 0; i--) {
      const st = b.steps[i]!;
      const pf = st.placedFor;
      if (!pf || (pf.moment !== "hold_start" && pf.moment !== "hold_end") || !pf.points.some((id) => inHold.has(id))) continue;
      const rest = pf.points.filter((id) => !inHold.has(id));
      if (rest.length === 0) {
        b.steps.splice(i, 1);
      } else {
        const listed = samplesWords(pf.points);
        if (!st.text.includes(listed)) continue; // the author reworded the step: leave their text alone
        b.steps[i] = { ...st, text: st.text.replace(listed, samplesWords(rest)), placedFor: { moment: pf.moment, points: rest } };
      }
      moved.push({ blockId: b.id, at: i, step: st });
    }
  }
  return moved.reverse();
}

/** Puts the parked sampling steps back (a step that was only shortened is replaced by its original). A block that is gone drops its step. */
function putBackHoldSteps(rec: MbrRecord): void {
  for (const m of rec.split?.moved ?? []) {
    const block = rec.sections.flatMap((s) => s.blocks).find((b) => b.id === m.blockId);
    if (!block) continue;
    const now = block.steps.findIndex((x) => x.id === m.step.id);
    if (now >= 0) block.steps[now] = m.step;
    else block.steps.splice(Math.min(m.at, block.steps.length), 0, m.step);
  }
}

/**
 * Called after every edit: a split must keep sitting between two sections and its hold limit must still exist. When an edit (a section
 * removed or moved last, a time limit removed) breaks that, the split is merged back (or the limit link dropped) and the change-log event
 * says so. The alternative, refusing the edit, would make removing a section impossible while a split points at it.
 */
function keepSplitValid(rec: MbrRecord): string | undefined {
  const sp = rec.split;
  if (!sp) return undefined;
  const at = rec.sections.findIndex((s) => s.id === sp.afterSectionId);
  if (at < 0 || at >= rec.sections.length - 1) {
    putBackHoldSteps(rec);
    delete rec.split;
    return "the split was removed and the record is one again, because a part would have been empty";
  }
  if (sp.holdEndStepId && !partTwoSteps(rec).some((x) => x.step.id === sp.holdEndStepId)) {
    // The chosen step was removed, or a section move put it in Part 1. Clearing it is simpler and kinder than refusing the edit; the open
    // item "Say at which step the hold ends" then shows again and the change log says why.
    delete sp.holdEndStepId;
    return "the step the hold ended at is no longer in Part 2, so the hold-end entry is back at the top of Part 2 until a step is chosen";
  }
  if (sp.holdLimitId && !rec.sections.some((s) => s.blocks.some((b) => b.timeLimits.some((t) => t.id === sp.holdLimitId)))) {
    delete sp.holdLimitId;
    return "the time limit the hold entries were compared with is gone, so they now read no limit stated";
  }
  return undefined;
}

const holdWords = (plan: SamplingPlan | undefined, id: string | undefined) => (id ? (plan?.holds ?? []).find((h) => h.id === id)?.label ?? id : undefined);

/** Splits the record after a section the author chose. `planHoldId` is optional: the author says which plan hold this gap is. */
export function splitMbr(project: Project, recordId: string, input: { afterSectionId: string; planHoldId?: string }, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    if (rec.split) throw new MbrError(`${rec.id} is already split; merge the parts first`);
    const at = rec.sections.findIndex((s) => s.id === input.afterSectionId);
    if (at < 0) throw new MbrError(`Section ${input.afterSectionId} is not in ${rec.id}`);
    if (at >= rec.sections.length - 1) throw new MbrError("The split must sit between two sections: Part 2 would be empty");
    const plan = planOf(project, rec);
    if (input.planHoldId && !(plan?.holds ?? []).some((h) => h.id === input.planHoldId)) throw new MbrError(`Hold ${input.planHoldId} is not in the sampling plan of ${rec.id}`);
    const split: MbrSplit = clean({ afterSectionId: input.afterSectionId, planHoldId: input.planHoldId });
    rec.split = split;
    if (input.planHoldId && plan) {
      const moved = takeHoldSteps(rec, plan, input.planHoldId);
      if (moved.length) split.moved = moved;
    }
    const a = rec.sections[at]!;
    const b = rec.sections[at + 1]!;
    return { action: "mbr_split", path: `mbr.${rec.id}`, detail: `Batch record ${rec.id} split into two parts between "${a.title}" and "${b.title}"`, after: clean({ afterSection: a.title, hold: holdWords(plan, input.planHoldId) }) };
  });
}

/** Undoes the split: one record again, with the sampling steps back where they were. The document numbers of the parts stay in the change log. */
export function mergeMbr(project: Project, recordId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const sp = rec.split;
    if (!sp) return undefined;
    const plan = planOf(project, rec);
    putBackHoldSteps(rec);
    delete rec.split;
    return { action: "mbr_merge", path: `mbr.${rec.id}`, detail: `Parts of batch record ${rec.id} merged back into one`, before: clean({ part1DocRef: sp.part1DocRef, part2DocRef: sp.part2DocRef, hold: holdWords(plan, sp.planHoldId) }) };
  });
}

export interface SplitPatch {
  part1DocRef?: string;
  part2DocRef?: string;
  /** null clears it. */
  planHoldId?: string | null;
  holdLimitId?: string | null;
  /** The step (in Part 2) after which the hold ends. null clears it. */
  holdEndStepId?: string | null;
}

/** Edits the document numbers of the parts, the plan hold the gap is, and the time limit the elapsed hold time is compared with. */
export function updateSplit(project: Project, recordId: string, patch: SplitPatch, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const sp = rec.split;
    if (!sp) throw new MbrError(`${rec.id} is not split`);
    const plan = planOf(project, rec);
    const before: Record<string, string | undefined> = {};
    const after: Record<string, string | undefined> = {};
    for (const k of ["part1DocRef", "part2DocRef"] as const) {
      if (patch[k] === undefined) continue;
      const v = text(patch[k]) || undefined;
      if (sp[k] === v) continue;
      before[k] = sp[k];
      after[k] = v;
      if (v === undefined) delete sp[k];
      else sp[k] = v;
    }
    if (patch.holdLimitId !== undefined && (patch.holdLimitId ?? undefined) !== sp.holdLimitId) {
      const label = (id: string | undefined) => (id ? rec.sections.flatMap((s) => s.blocks.flatMap((b) => b.timeLimits)).find((t) => t.id === id)?.label ?? id : undefined);
      before.holdLimit = label(sp.holdLimitId);
      after.holdLimit = label(patch.holdLimitId ?? undefined);
      if (patch.holdLimitId === null) delete sp.holdLimitId;
      else sp.holdLimitId = patch.holdLimitId;
    }
    if (patch.holdEndStepId !== undefined && (patch.holdEndStepId ?? undefined) !== sp.holdEndStepId) {
      const steps = partTwoSteps(rec);
      if (patch.holdEndStepId && !steps.some((x) => x.step.id === patch.holdEndStepId)) throw new MbrError("The hold can only end at a step of Part 2");
      const numbers = numberSteps(rec);
      const words = (id: string | undefined) => (id ? `step ${numbers.get(id) ?? id}` : undefined);
      before.holdEndStep = words(sp.holdEndStepId);
      after.holdEndStep = words(patch.holdEndStepId ?? undefined);
      if (patch.holdEndStepId === null) delete sp.holdEndStepId;
      else sp.holdEndStepId = patch.holdEndStepId;
    }
    if (patch.planHoldId !== undefined && (patch.planHoldId ?? undefined) !== sp.planHoldId) {
      if (patch.planHoldId && !(plan?.holds ?? []).some((h) => h.id === patch.planHoldId)) throw new MbrError(`Hold ${patch.planHoldId} is not in the sampling plan of ${rec.id}`);
      before.hold = holdWords(plan, sp.planHoldId);
      after.hold = holdWords(plan, patch.planHoldId ?? undefined);
      // The sampling steps follow the hold: the old ones go back, the new hold's leave the sections.
      putBackHoldSteps(rec);
      delete sp.moved;
      if (patch.planHoldId === null) delete sp.planHoldId;
      else {
        sp.planHoldId = patch.planHoldId;
        const moved = plan ? takeHoldSteps(rec, plan, patch.planHoldId) : [];
        if (moved.length) sp.moved = moved;
      }
    }
    if (Object.keys(after).length === 0) return undefined;
    return { action: "mbr_split_update", path: `mbr.${rec.id}`, detail: `Split of batch record ${rec.id} edited`, before, after };
  });
}

// ------------------------------------------------------------------ blocks

export function addBlockFromLibrary(project: Project, recordId: string, sectionId: string, lib: MbrLibraryBlock, actor: Actor, index?: number): { project: Project; blockId: string } {
  let blockId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const s = sectionOf(rec, sectionId);
    const block = instantiateBlock(lib, ids, { unitOp: s.unitOp, trd: trdOf(project, rec), plan: planOf(project, rec), at: actor.at });
    blockId = block.id;
    const at = index === undefined ? s.blocks.length : Math.max(0, Math.min(index, s.blocks.length));
    s.blocks.splice(at, 0, block);
    // A block with places for samples gets its sampling steps from the sample rows the section already holds. (A sample table added after
    // the process blocks cannot see their places: the rows then show as open items until a step names them.)
    placeSampleSteps(s, s.blocks.map((b) => (b.id === block.id ? lib : undefined)), planOf(project, rec), ids, new Set([block.id]));
    return { action: "mbr_block_add", path: rowPath(rec, s, block), detail: `Block "${block.title}" (library version ${lib.version}) added to "${s.title}" in ${rec.id}`, after: { title: block.title } };
  });
  return { project: out, blockId };
}

export function addCustomBlock(project: Project, recordId: string, sectionId: string, input: { title: string }, actor: Actor): { project: Project; blockId: string } {
  let blockId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const s = sectionOf(rec, sectionId);
    const title = text(input.title);
    if (!title) throw new MbrError("The block needs a title");
    blockId = ids("BL");
    s.blocks.push({ id: blockId, title, steps: [], params: [], samples: [], timeLimits: [], cmoFields: [] });
    return { action: "mbr_block_add", path: `mbr.${rec.id}.${s.id}.${blockId}`, detail: `Block "${title}" (written here, not from the library) added to "${s.title}" in ${rec.id}`, after: { title } };
  });
  return { project: out, blockId };
}

export interface BlockPatch {
  title?: string;
  note?: string;
  cmoFields?: string[];
}

export function updateBlock(project: Project, recordId: string, blockId: string, patch: BlockPatch, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block } = blockLoc(rec, blockId);
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    if (patch.title !== undefined) {
      const t = text(patch.title);
      if (!t) throw new MbrError("The block needs a title");
      if (t !== block.title) {
        before.title = block.title;
        after.title = t;
        block.title = t;
      }
    }
    if (patch.note !== undefined) {
      const n = text(patch.note) || undefined;
      if (n !== block.note) {
        before.notes = block.note;
        after.notes = n;
        if (n === undefined) delete block.note;
        else block.note = n;
      }
    }
    if (patch.cmoFields !== undefined) {
      const f = patch.cmoFields.map(text).filter(Boolean);
      if (JSON.stringify(f) !== JSON.stringify(block.cmoFields)) {
        before.cmoFields = block.cmoFields.join("; ") || undefined;
        after.cmoFields = f.join("; ") || undefined;
        block.cmoFields = f;
      }
    }
    if (Object.keys(after).length === 0) return undefined;
    return { action: "mbr_block_update", path: rowPath(rec, section, block), detail: `Block "${block.title}" edited in ${rec.id}`, before, after };
  });
}

/** Moves a block one place. At the edge of a section it moves into the neighbouring section (to its end or start). */
export function moveBlock(project: Project, recordId: string, blockId: string, delta: -1 | 1, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = blockLoc(rec, blockId);
    const j = index + delta;
    let where = "";
    if (j >= 0 && j < section.blocks.length) {
      section.blocks.splice(index, 1);
      section.blocks.splice(j, 0, block);
      where = `in "${section.title}"`;
    } else {
      const si = rec.sections.indexOf(section) + delta;
      const target = rec.sections[si];
      if (!target) return undefined;
      section.blocks.splice(index, 1);
      if (delta < 0) target.blocks.push(block);
      else target.blocks.unshift(block);
      where = `to "${target.title}"`;
    }
    return { action: "mbr_block_move", path: `mbr.${rec.id}.${block.id}`, detail: `Block "${block.title}" moved ${delta < 0 ? "up" : "down"} ${where} in ${rec.id}` };
  });
}

export function removeBlock(project: Project, recordId: string, blockId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block } = blockLoc(rec, blockId);
    section.blocks = section.blocks.filter((b) => b.id !== blockId);
    return { action: "mbr_block_remove", path: rowPath(rec, section, block), detail: `Block "${block.title}" removed from "${section.title}" in ${rec.id}`, before: { title: block.title, steps: block.steps.map((s) => s.text).join(" | ") || undefined, blocks: block } };
  });
}

/**
 * Brings a block up to the library version. The step text, title, note and CMO list become the library's (the earlier text is kept in
 * the change log); steps keep their ids by position, so cross-references to them survive. Parameter and time-limit rows are matched by
 * key: existing rows keep everything the author entered, rows the library gained are added, rows it dropped stay (removing a row is
 * the author's decision). Sample rows are untouched: the sampling plan owns them.
 */
export function updateBlockFromLibrary(project: Project, recordId: string, blockId: string, lib: MbrLibraryBlock, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    if (block.libraryId !== lib.id) throw new MbrError(`Block ${blockId} was not made from library block ${lib.id}`);
    if (block.libraryVersion === lib.version) return undefined;
    const before = { title: block.title, steps: block.steps.map((s) => s.text).join(" | ") || undefined, cmoFields: block.cmoFields.join("; ") || undefined, notes: block.note };
    const ctx: BlockContext = { unitOp: section.unitOp, trd: trdOf(project, rec), plan: planOf(project, rec), at: actor.at };
    block.title = lib.title;
    block.steps = lib.steps.map((t, i) => ({ id: block.steps[i]?.id ?? ids("ST"), text: t }));
    block.cmoFields = [...lib.cmoFields];
    if (lib.forms) block.forms = structuredClone(lib.forms);
    else delete block.forms;
    if (lib.note) block.note = lib.note;
    else delete block.note;
    for (const p of lib.params) {
      if (block.params.some((r) => r.key === p.key)) continue;
      block.params.push(clean({ id: ids("R"), key: p.key, label: p.label, trd: trdRowFor(ctx, p.collection, p.itemKey, p.field) }));
    }
    for (const t of lib.timeLimits) {
      if (block.timeLimits.some((r) => r.key === t.key)) continue;
      const trd = trdRowFor(ctx, t.collection, t.itemKey, t.field);
      block.timeLimits.push(clean({ id: ids("R"), key: t.key, label: t.label, trd, value: trd && trd.status === "established" ? trd.text : undefined, unit: trd && trd.status === "established" ? trd.unit : undefined, targets: [] }));
    }
    const used = block.libraryVersion;
    block.libraryVersion = lib.version;
    const after = { title: block.title, steps: block.steps.map((s) => s.text).join(" | ") || undefined, cmoFields: block.cmoFields.join("; ") || undefined, notes: block.note };
    return { action: "mbr_block_library_update", path: rowPath(rec, section, block), detail: `Block "${block.title}" updated from library version ${used ?? "?"} to ${lib.version} in ${rec.id}`, before, after };
  });
}

/** What changed between the version a block was made from and the library's current one (for the review before updating). */
export function libraryDifference(block: MbrBlock, lib: MbrLibraryBlock): { titleChanged: boolean; stepsAdded: number; stepsRemoved: number; stepsChanged: number; paramsAdded: string[] } {
  const old = block.libraryVersion !== undefined ? blockVersion(lib, block.libraryVersion) : undefined;
  const mine = block.steps.map((s) => s.text);
  const n = Math.min(mine.length, lib.steps.length);
  let changed = 0;
  for (let i = 0; i < n; i++) if (mine[i] !== lib.steps[i]) changed++;
  return {
    titleChanged: Boolean(old && old.title !== lib.title) || block.title !== lib.title,
    stepsAdded: Math.max(0, lib.steps.length - mine.length),
    stepsRemoved: Math.max(0, mine.length - lib.steps.length),
    stepsChanged: changed,
    paramsAdded: lib.params.filter((p) => !block.params.some((r) => r.key === p.key)).map((p) => p.label),
  };
}

// ------------------------------------------------------------------ steps

function stepLoc(rec: MbrRecord, stepId: string) {
  for (const section of rec.sections) for (const block of section.blocks) {
    const index = block.steps.findIndex((s) => s.id === stepId);
    if (index >= 0) return { section, block, index };
  }
  throw new MbrError(`Step ${stepId} is not in ${rec.id}`);
}

export function addMbrStep(project: Project, recordId: string, blockId: string, stepText: string, actor: Actor, index?: number): { project: Project; stepId: string } {
  let stepId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    stepId = ids("ST");
    const at = index === undefined ? block.steps.length : Math.max(0, Math.min(index, block.steps.length));
    block.steps.splice(at, 0, { id: stepId, text: stepText });
    return { action: "mbr_step_add", path: rowPath(rec, section, block, stepId), detail: `Step added to block "${block.title}" in ${rec.id}`, after: { text: stepText } };
  });
  return { project: out, stepId };
}

export function updateMbrStep(project: Project, recordId: string, stepId: string, stepText: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = stepLoc(rec, stepId);
    const step = block.steps[index]!;
    if (step.text === stepText) return undefined;
    const before = step.text;
    step.text = stepText;
    return { action: "mbr_step_update", path: rowPath(rec, section, block, stepId), detail: `Step text edited in block "${block.title}" in ${rec.id}`, before: { text: before }, after: { text: stepText } };
  });
}

export function moveMbrStep(project: Project, recordId: string, stepId: string, delta: -1 | 1, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = stepLoc(rec, stepId);
    const j = index + delta;
    if (j < 0 || j >= block.steps.length) return undefined;
    const [s] = block.steps.splice(index, 1);
    block.steps.splice(j, 0, s!);
    return { action: "mbr_step_move", path: rowPath(rec, section, block, stepId), detail: `Step moved ${delta < 0 ? "up" : "down"} in block "${block.title}" in ${rec.id}` };
  });
}

export function removeMbrStep(project: Project, recordId: string, stepId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = stepLoc(rec, stepId);
    const [s] = block.steps.splice(index, 1);
    return { action: "mbr_step_remove", path: rowPath(rec, section, block, stepId), detail: `Step removed from block "${block.title}" in ${rec.id}`, before: { text: s!.text } };
  });
}

// ------------------------------------------------------------------ parameter rows

export interface TrdRowRef {
  collection: MbrTrdRef["collection"];
  itemKey: string;
  field: string;
}

export function addParamRow(project: Project, recordId: string, blockId: string, input: { label: string; ref?: TrdRowRef }, actor: Actor): { project: Project; rowId: string } {
  let rowId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    const label = text(input.label);
    if (!label) throw new MbrError("The row needs a label");
    rowId = ids("R");
    const trd = input.ref ? trdRowFor({ unitOp: section.unitOp, trd: trdOf(project, rec), at: actor.at }, input.ref.collection, input.ref.itemKey, input.ref.field) : undefined;
    block.params.push(clean({ id: rowId, label, trd }));
    return { action: "mbr_row_add", path: rowPath(rec, section, block, rowId), detail: `Parameter row "${label}" added to block "${block.title}" in ${rec.id}`, after: clean({ label, trdValue: trd ? (trd.text ? [trd.text, trd.unit].filter(Boolean).join(" ") : "value not held by the site") : undefined }) };
  });
  return { project: out, rowId };
}

export interface ParamPatch {
  label?: string;
  mbrValue?: string | null;
  mbrUnit?: string | null;
  /** null clears the choice (the row reads "not decided" again). */
  choice?: MbrChoice | null;
  reason?: string | null;
  studyPoint?: boolean;
}

const choiceWords = (c: MbrChoice | undefined) => (c ? MBR_CHOICE_LABEL[c] : "Not decided");

function paramSnapshot(r: MbrParamRow) {
  return { label: r.label, mbrValue: r.mbrValue, mbrUnit: r.mbrUnit, choice: choiceWords(r.choice), reason: r.reason, studyPoint: r.studyPoint ? "Yes" : "No" };
}

function paramLoc(rec: MbrRecord, rowId: string) {
  for (const section of rec.sections) for (const block of section.blocks) {
    const row = block.params.find((p) => p.id === rowId);
    if (row) return { section, block, row };
  }
  throw new MbrError(`Row ${rowId} is not in ${rec.id}`);
}

export function setParam(project: Project, recordId: string, rowId: string, patch: ParamPatch, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, row } = paramLoc(rec, rowId);
    const before = paramSnapshot(row);
    if (patch.label !== undefined) {
      const l = text(patch.label);
      if (!l) throw new MbrError("The row needs a label");
      row.label = l;
    }
    if (patch.choice !== undefined) {
      if (patch.choice === null) delete row.choice;
      else row.choice = patch.choice;
      if (patch.choice === "same_as_trd") {
        // "Same as TRD" makes the MBR value the TRD value (the unit too, copied as the TRD states it). A TRD that holds no value leaves
        // the MBR value blank: the row then reads "value not held by the site", never a made-up number.
        if (patch.mbrValue !== undefined || patch.mbrUnit !== undefined) throw new MbrError("While the choice is 'same as TRD' the batch record value follows the TRD value. Choose 'tightened by the CMO' to enter a different value.");
        const t = row.trd && row.trd.status === "established" ? row.trd : undefined;
        if (t?.text) row.mbrValue = t.text;
        else delete row.mbrValue;
        if (t?.unit) row.mbrUnit = t.unit;
        else delete row.mbrUnit;
      }
    }
    if (patch.mbrValue !== undefined || patch.mbrUnit !== undefined) {
      if (row.choice === "same_as_trd") throw new MbrError("While the choice is 'same as TRD' the batch record value follows the TRD value. Choose 'tightened by the CMO' to enter a different value.");
      if (patch.mbrValue !== undefined) {
        const v = text(patch.mbrValue);
        if (v) row.mbrValue = v;
        else delete row.mbrValue;
      }
      if (patch.mbrUnit !== undefined) {
        const u = text(patch.mbrUnit);
        if (u) row.mbrUnit = u;
        else delete row.mbrUnit;
      }
    }
    if (patch.reason !== undefined) {
      const r = text(patch.reason);
      if (r) row.reason = r;
      else delete row.reason;
    }
    if (patch.studyPoint !== undefined) {
      if (patch.studyPoint) row.studyPoint = true;
      else delete row.studyPoint;
    }
    const after = paramSnapshot(row);
    if (JSON.stringify(before) === JSON.stringify(after)) return undefined;
    return { action: "mbr_row_update", path: rowPath(rec, section, block, rowId), detail: `Parameter row "${row.label}" edited in block "${block.title}" in ${rec.id}`, before, after };
  });
}

export function removeParamRow(project: Project, recordId: string, rowId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, row } = paramLoc(rec, rowId);
    block.params = block.params.filter((p) => p.id !== rowId);
    return { action: "mbr_row_remove", path: rowPath(rec, section, block, rowId), detail: `Parameter row "${row.label}" removed from block "${block.title}" in ${rec.id}`, before: paramSnapshot(row) };
  });
}

// ------------------------------------------------------------------ TRD changes

/** The TRD value as the TRD says it now, for a row's reference. Undefined when the TRD record is gone. */
export function liveTrdValue(project: Project, rec: MbrRecord, ref: MbrTrdRef, at = ref.copiedAt): MbrTrdRef | undefined {
  const doc = project.trd.documents.find((d) => d.id === ref.trdId);
  const unitOp = ref.path.split(".")[1];
  if (!doc || !unitOp) return undefined;
  void rec;
  return resolveTrdValue(doc, unitOp, ref.collection, ref.itemKey, ref.field, at);
}

export interface TrdNotice {
  blockId: string;
  rowId: string;
  kind: "param" | "time_limit";
  label: string;
  /** The TRD record the value was copied from is gone: there is nothing to update from. */
  trdGone: boolean;
}

/** Rows whose TRD value changed since it was copied ("TRD value changed since this was set"). */
export function trdNotices(project: Project, rec: MbrRecord): TrdNotice[] {
  const out: TrdNotice[] = [];
  const check = (blockId: string, rowId: string, kind: TrdNotice["kind"], label: string, ref: MbrTrdRef | undefined) => {
    if (!ref) return;
    const live = liveTrdValue(project, rec, ref);
    if (!live) out.push({ blockId, rowId, kind, label, trdGone: true });
    else if (trdValueDiffers(ref, live)) out.push({ blockId, rowId, kind, label, trdGone: false });
  };
  for (const s of rec.sections) for (const b of s.blocks) {
    b.params.forEach((p) => check(b.id, p.id, "param", p.label, p.trd));
    b.timeLimits.forEach((t) => check(b.id, t.id, "time_limit", t.label, t.trd));
  }
  return out;
}

/**
 * Brings one row up to the TRD value as it is now. The copy of the TRD value is replaced; where the row says "same as TRD" the MBR
 * value follows it; where the author tightened the value, the MBR value is left alone. A time limit's critical limit is the TRD value,
 * so it follows. Only this click does it: a changed TRD never rewrites the batch record by itself.
 */
export function updateRowFromTrd(project: Project, recordId: string, rowId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    for (const section of rec.sections) for (const block of section.blocks) {
      const row = block.params.find((p) => p.id === rowId);
      const limit = block.timeLimits.find((t) => t.id === rowId);
      const target = row ?? limit;
      if (!target) continue;
      if (!target.trd) throw new MbrError("This row has no TRD value to update from");
      const live = liveTrdValue(project, rec, target.trd, actor.at);
      if (!live) throw new MbrError("The TRD record is no longer in the project");
      if (!trdValueDiffers(target.trd, live)) return undefined;
      const beforeText = [target.trd.text, target.trd.unit].filter(Boolean).join(" ") || "value not held by the site";
      const afterText = [live.text, live.unit].filter(Boolean).join(" ") || "value not held by the site";
      target.trd = live;
      if (row && row.choice === "same_as_trd") {
        if (live.status === "established" && live.text) row.mbrValue = live.text;
        else delete row.mbrValue;
        if (live.status === "established" && live.unit) row.mbrUnit = live.unit;
        else delete row.mbrUnit;
      }
      if (limit) {
        if (live.status === "established" && live.text) limit.value = live.text;
        else delete limit.value;
        if (live.status === "established" && live.unit) limit.unit = live.unit;
        else delete limit.unit;
      }
      return { action: "mbr_trd_refresh", path: rowPath(rec, section, block, rowId), detail: `TRD value brought up to date for "${target.label}" in block "${block.title}" in ${rec.id}`, before: { trdValue: beforeText }, after: { trdValue: afterText } };
    }
    throw new MbrError(`Row ${rowId} is not in ${rec.id}`);
  });
}

// ------------------------------------------------------------------ time limits

function limitLoc(rec: MbrRecord, limitId: string) {
  for (const section of rec.sections) for (const block of section.blocks) {
    const limit = block.timeLimits.find((t) => t.id === limitId);
    if (limit) return { section, block, limit };
  }
  throw new MbrError(`Time limit ${limitId} is not in ${rec.id}`);
}

const limitSnapshot = (t: MbrTimeLimit) => ({ label: t.label, value: t.value, unit: t.unit });

export function addTimeLimit(project: Project, recordId: string, blockId: string, input: { label: string; ref?: TrdRowRef }, actor: Actor): { project: Project; limitId: string } {
  let limitId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    const label = text(input.label);
    if (!label) throw new MbrError("The time limit needs a label");
    limitId = ids("R");
    const trd = input.ref ? trdRowFor({ unitOp: section.unitOp, trd: trdOf(project, rec), at: actor.at }, input.ref.collection, input.ref.itemKey, input.ref.field) : undefined;
    const ok = trd && trd.status === "established";
    block.timeLimits.push(clean({ id: limitId, label, trd, value: ok ? trd.text : undefined, unit: ok ? trd.unit : undefined, targets: [] }));
    return { action: "mbr_time_limit_add", path: rowPath(rec, section, block, limitId), detail: `Time limit "${label}" added to block "${block.title}" in ${rec.id}`, after: { label } };
  });
  return { project: out, limitId };
}

export function setTimeLimit(project: Project, recordId: string, limitId: string, patch: { label?: string; value?: string | null; unit?: string | null }, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, limit } = limitLoc(rec, limitId);
    const before = limitSnapshot(limit);
    if (patch.label !== undefined) {
      const l = text(patch.label);
      if (!l) throw new MbrError("The time limit needs a label");
      limit.label = l;
    }
    if (patch.value !== undefined) {
      const v = text(patch.value);
      if (v) limit.value = v;
      else delete limit.value;
    }
    if (patch.unit !== undefined) {
      const u = text(patch.unit);
      if (u) limit.unit = u;
      else delete limit.unit;
    }
    const after = limitSnapshot(limit);
    if (JSON.stringify(before) === JSON.stringify(after)) return undefined;
    return { action: "mbr_time_limit_update", path: rowPath(rec, section, block, limitId), detail: `Time limit "${limit.label}" edited in block "${block.title}" in ${rec.id}`, before, after };
  });
}

export function removeTimeLimit(project: Project, recordId: string, limitId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, limit } = limitLoc(rec, limitId);
    block.timeLimits = block.timeLimits.filter((t) => t.id !== limitId);
    return { action: "mbr_time_limit_remove", path: rowPath(rec, section, block, limitId), detail: `Time limit "${limit.label}" removed from block "${block.title}" in ${rec.id}`, before: { ...limitSnapshot(limit), targets: limit.targets } };
  });
}

export interface TargetInput {
  label: string;
  value?: string;
  unit?: string;
  fromStepId?: string;
  toStepId?: string;
}

export function addTarget(project: Project, recordId: string, limitId: string, input: TargetInput, actor: Actor): { project: Project; targetId: string } {
  let targetId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const { section, block, limit } = limitLoc(rec, limitId);
    const label = text(input.label);
    if (!label) throw new MbrError("The target needs a label");
    targetId = ids("R");
    limit.targets.push(clean({ id: targetId, label, value: text(input.value) || undefined, unit: text(input.unit) || undefined, fromStepId: input.fromStepId || undefined, toStepId: input.toStepId || undefined }));
    return { action: "mbr_target_add", path: rowPath(rec, section, block, targetId), detail: `Target "${label}" added under time limit "${limit.label}" in ${rec.id}`, after: clean({ label, value: text(input.value) || undefined, unit: text(input.unit) || undefined }) };
  });
  return { project: out, targetId };
}

export function updateTarget(project: Project, recordId: string, targetId: string, patch: Partial<Record<keyof TargetInput, string | null>>, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    for (const section of rec.sections) for (const block of section.blocks) for (const limit of block.timeLimits) {
      const t = limit.targets.find((x) => x.id === targetId);
      if (!t) continue;
      const snap = () => ({ label: t.label, value: t.value, unit: t.unit, fromStep: t.fromStepId, toStep: t.toStepId });
      const before = snap();
      for (const k of ["label", "value", "unit", "fromStepId", "toStepId"] as const) {
        if (patch[k] === undefined) continue;
        const v = text(patch[k]);
        if (k === "label" && !v) throw new MbrError("The target needs a label");
        if (v) t[k] = v;
        else delete t[k];
      }
      const after = snap();
      if (JSON.stringify(before) === JSON.stringify(after)) return undefined;
      return { action: "mbr_target_update", path: rowPath(rec, section, block, targetId), detail: `Target "${t.label}" edited under time limit "${limit.label}" in ${rec.id}`, before, after };
    }
    throw new MbrError(`Target ${targetId} is not in ${rec.id}`);
  });
}

export function removeTarget(project: Project, recordId: string, targetId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    for (const section of rec.sections) for (const block of section.blocks) for (const limit of block.timeLimits) {
      const t = limit.targets.find((x) => x.id === targetId);
      if (!t) continue;
      limit.targets = limit.targets.filter((x) => x.id !== targetId);
      return { action: "mbr_target_remove", path: rowPath(rec, section, block, targetId), detail: `Target "${t.label}" removed from time limit "${limit.label}" in ${rec.id}`, before: { label: t.label, value: t.value, unit: t.unit } };
    }
    throw new MbrError(`Target ${targetId} is not in ${rec.id}`);
  });
}

// ------------------------------------------------------------------ sample rows

/** Puts a sample row for each listed plan point into a block, skipping those the block already holds. Returns the point numbers added. */
function pushSampleRows(plan: SamplingPlan, block: MbrBlock, pointIds: readonly string[], ids: IdIssuer): string[] {
  const have = new Set(block.samples.map((s) => s.pointId));
  const added: string[] = [];
  for (const pid of pointIds) {
    const p = plan.points.find((x) => x.id === pid);
    if (!p) throw new MbrError(`Sample point ${pid} is not in ${plan.id}`);
    if (have.has(pid)) continue;
    block.samples.push(sampleRow(plan, p, ids("R")));
    added.push(pid);
  }
  return added;
}

export function addSampleRows(project: Project, recordId: string, blockId: string, pointIds: string[], actor: Actor): Project {
  return mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    const plan = planOf(project, rec);
    if (!plan) throw new MbrError("This batch record has no sampling plan to take sample rows from");
    const added = pushSampleRows(plan, block, pointIds, ids);
    if (added.length === 0) return undefined;
    return { action: "mbr_sample_add", path: rowPath(rec, section, block), detail: `${added.length} sample row${added.length === 1 ? "" : "s"} (${added.join(", ")}) added to block "${block.title}" in ${rec.id}`, after: { samplingPointIds: added.join(", ") } };
  });
}

export function removeSampleRow(project: Project, recordId: string, rowId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    for (const section of rec.sections) for (const block of section.blocks) {
      const row = block.samples.find((s) => s.id === rowId);
      if (!row) continue;
      block.samples = block.samples.filter((s) => s.id !== rowId);
      return { action: "mbr_sample_remove", path: rowPath(rec, section, block, rowId), detail: `Sample row ${row.pointId} removed from block "${block.title}" in ${rec.id}`, before: { samplingPointIds: row.pointId, test: row.test } };
    }
    throw new MbrError(`Sample row ${rowId} is not in ${rec.id}`);
  });
}

/** Brings a sample row up to what the sampling plan says now. */
export function updateSampleRowFromPlan(project: Project, recordId: string, rowId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    for (const section of rec.sections) for (const block of section.blocks) {
      const row = block.samples.find((s) => s.id === rowId);
      if (!row) continue;
      const plan = project.sampling.plans.find((p) => p.id === row.planId);
      const point = plan?.points.find((p) => p.id === row.pointId);
      if (!plan || !point) throw new MbrError(`Sample point ${row.pointId} is no longer in the sampling plan`);
      const d = sampleDiff(row, plan);
      if (d.keys.length === 0) return undefined;
      const live = sampleFieldsOf(plan, point);
      const before: Record<string, string | undefined> = {};
      const after: Record<string, string | undefined> = {};
      for (const k of d.keys) {
        before[k] = row[k];
        after[k] = live[k];
        if (live[k] === undefined) delete row[k];
        else row[k] = live[k] as string;
      }
      return { action: "mbr_sample_refresh", path: rowPath(rec, section, block, rowId), detail: `Sample row ${row.pointId} brought up to date with the sampling plan in block "${block.title}" in ${rec.id}`, before, after };
    }
    throw new MbrError(`Sample row ${rowId} is not in ${rec.id}`);
  });
}

export interface SampleNotice {
  blockId: string;
  rowId: string;
  pointId: string;
  missing: boolean;
  keys: string[];
}

/** Sample rows that no longer say what the sampling plan says ("changed in the sampling plan"). */
export function sampleNotices(project: Project, rec: MbrRecord): SampleNotice[] {
  const out: SampleNotice[] = [];
  for (const s of rec.sections) for (const b of s.blocks) for (const r of b.samples) {
    const plan = project.sampling.plans.find((p) => p.id === r.planId);
    const d = sampleDiff(r, plan);
    if (d.missing || d.keys.length) out.push({ blockId: b.id, rowId: r.id, pointId: r.pointId, missing: d.missing, keys: d.keys });
  }
  return out;
}

// ------------------------------------------------------------------ plan points the record leaves out

/**
 * A plan point that names no unit operation of the process: "none" (supporting work that belongs to no single step) or "custom_step" (a step
 * the plan's author labelled freely). No section of a record is "its" section, so the author chooses where it goes.
 */
const namesNoUnitOp = (p: SamplingPoint): boolean => p.unitOp === UNIT_OP_NONE || p.unitOp === UNIT_OP_CUSTOM_STEP;

export interface PlanPointNotInRecord {
  pointId: string;
  /** What is tested, as a sample row of this record would name it. */
  test: string;
  /** Sections of this record that could take the point: those on its unit operation, or every section when the point names none. */
  sectionIds: string[];
  /** The plan names no unit operation for the point, so nothing says which section it belongs in ("choose where"). */
  chooseWhere: boolean;
}

/**
 * The points of the record's linked sampling plan that no sample row of the record covers ("in the sampling plan, not in this batch record").
 * The plan covers the whole PPQ and a record is often one part of it, so only a point whose unit operation matches a section of THIS record
 * is listed: a point on another unit operation is another record's business. A point that names no unit operation fits any section and is
 * listed as "choose where". Nothing is added for the author; this only points at the difference.
 */
export function planPointsNotInRecord(project: Project, rec: MbrRecord): PlanPointNotInRecord[] {
  const plan = planOf(project, rec);
  if (!plan) return [];
  const covered = new Set<string>();
  for (const s of rec.sections) for (const b of s.blocks) for (const r of b.samples) if (r.planId === plan.id) covered.add(r.pointId);
  const out: PlanPointNotInRecord[] = [];
  for (const p of plan.points) {
    if (covered.has(p.id)) continue;
    const free = namesNoUnitOp(p);
    const sections = free ? rec.sections : rec.sections.filter((s) => s.unitOp === p.unitOp);
    if (sections.length === 0) continue;
    out.push({ pointId: p.id, test: sampleFieldsOf(plan, p).test, sectionIds: sections.map((s) => s.id), chooseWhere: free });
  }
  return out;
}

/** The library block a record block was made from; undefined for a block the author wrote, or whose library block is gone. */
const libraryOf = (b: MbrBlock, library: readonly MbrLibraryBlock[]): MbrLibraryBlock | undefined => (b.libraryId ? library.find((l) => l.id === b.libraryId) : undefined);

/**
 * The block of a section that takes a new sample row: the first block whose library block takes this kind of sample (the sample table, which
 * is where a new record puts its rows), else the one block of the section that already holds sample rows. When neither tells, no block is
 * picked for the author: the section has no sample block or several, and the author chooses in the block's own sample picker.
 */
export function sampleHomeBlock(section: MbrSection, point: SamplingPoint, library: readonly MbrLibraryBlock[]): MbrBlock | undefined {
  const made = section.blocks.find((b) => {
    const lib = libraryOf(b, library);
    return lib !== undefined && sampleTypeFits(point, lib.sampleTypes);
  });
  if (made) return made;
  const holding = section.blocks.filter((b) => b.samples.length > 0);
  return holding.length === 1 ? holding[0] : undefined;
}

/**
 * Writes the sampling step for a sample added to a record that already exists, as a new record writes it (placeSampleSteps): in the block of
 * the section that names a place for the moment, right after the library step that place follows, in the library's words. The place is found
 * by the text of that step, not by its number, so a block whose steps were added, moved or reworded is not guessed at: when the step is gone,
 * no step is written and the sample shows as an open item ("No step names this sample"). A sample of the hold that a split record stands
 * for is told on the hold entry and gets no step. A step the author may have reworded is never rewritten: the sample gets a step of its own.
 * Returns the block the step went into.
 */
function placeStepForAddedSample(rec: MbrRecord, section: MbrSection, point: SamplingPoint, library: readonly MbrLibraryBlock[], ids: IdIssuer): MbrBlock | undefined {
  const moment = sampleMomentKey(point);
  if (!moment) return undefined;
  if (rec.split?.planHoldId && point.flow?.holdId === rec.split.planHoldId && (moment === "hold_start" || moment === "hold_end")) return undefined;
  for (const block of section.blocks) {
    const lib = libraryOf(block, library);
    const slots = lib?.sampleSlots;
    const slot = slots?.find((s) => s.moment === moment);
    if (!lib || !slots || !slot) continue;
    let at = 0;
    if (slot.afterStep > 0) {
      const follows = lib.steps[slot.afterStep - 1];
      const i = block.steps.findIndex((st) => !st.placedFor && st.text === follows);
      if (i < 0) continue;
      at = i + 1;
    }
    // Sampling steps at one place stay in the order the slots are written in, as placeSampleSteps leaves them.
    const rank = (m: string) => slots.findIndex((s) => s.moment === m);
    for (;;) {
      const next = block.steps[at]?.placedFor;
      if (!next || slots[rank(next.moment)]?.afterStep !== slot.afterStep || rank(next.moment) > rank(moment)) break;
      at++;
    }
    block.steps.splice(at, 0, { id: ids("ST"), text: slot.text.replace("{samples}", samplesWords([point.id])), placedFor: { moment, points: [point.id] } });
    return block;
  }
  return undefined;
}

/**
 * Adds the sample row of a plan point that the record leaves out (planPointsNotInRecord) to a section. The row goes into the block that
 * holds the section's samples (sampleHomeBlock) and its sampling step is written where a block names a place for the moment
 * (placeStepForAddedSample). One logged edit. Where no step could be written, the sample shows as an open item until the author writes it.
 */
export function addPlanPointToSection(project: Project, recordId: string, sectionId: string, pointId: string, library: readonly MbrLibraryBlock[], actor: Actor): Project {
  return mutate(project, recordId, actor, (rec, ids) => {
    const section = sectionOf(rec, sectionId);
    const plan = planOf(project, rec);
    if (!plan) throw new MbrError("This batch record has no sampling plan to take sample rows from");
    const point = plan.points.find((x) => x.id === pointId);
    if (!point) throw new MbrError(`Sample point ${pointId} is not in ${plan.id}`);
    const left = planPointsNotInRecord(project, rec).find((x) => x.pointId === pointId);
    if (!left) return undefined; // the record has a row for it already: nothing to add
    if (!left.sectionIds.includes(sectionId)) throw new MbrError(`Sample point ${pointId} does not belong in section "${section.title}"`);
    const home = sampleHomeBlock(section, point, library);
    if (!home) throw new MbrError(`Section "${section.title}" has no block that holds sample rows: add the row in the block you choose`);
    pushSampleRows(plan, home, [pointId], ids);
    const stepBlock = placeStepForAddedSample(rec, section, point, library, ids);
    return {
      action: "mbr_sample_add",
      path: rowPath(rec, section, home),
      detail: `1 sample row (${pointId}) added to block "${home.title}" in ${rec.id} from the open items (in the sampling plan, not in the batch record); ${stepBlock ? `its sampling step was written in block "${stepBlock.title}"` : "no sampling step was written for it"}`,
      after: { samplingPointIds: pointId },
    };
  });
}

// ------------------------------------------------------------------ open items and TRD requirements

export interface TrdRequirement {
  stepId: string;
  unitOp: string;
  stepLabel: string;
  collection: TrdItem["collection"] & MbrTrdRef["collection"];
  itemKey: string;
  label: string;
  /** The field a new row would pull (set point, PAR, NOR or the first field that holds a value). */
  field: string;
  /** Library blocks that pull this item. */
  suggestedBlockIds: string[];
}

/** The field of a TRD item that carries its value, in the order a batch record needs it: set point, then PAR, then NOR, then a field. */
export function requirementField(item: TrdItem): string | undefined {
  const lim = item.limits;
  if (lim?.setPoint) return "setPoint";
  const established = (key: string) => {
    const f = item.fields.find((x) => x.key === key);
    return f ? effectiveField(f).status === "established" : false;
  };
  if (established("setPoint")) return "setPoint";
  if (lim?.par) return "par";
  if (lim?.nor) return "nor";
  const other = item.fields.find((f) => f.key !== "classification" && effectiveField(f).status === "established");
  return other?.key;
}

/** TRD parameters and in-process controls with a value that no row of the record carries ("TRD requirement without an MBR step"). */
export function trdRequirementsWithoutStep(rec: MbrRecord, trd: TrdDocument | undefined, library: readonly MbrLibraryBlock[] = []): TrdRequirement[] {
  if (!trd) return [];
  const covered = new Set<string>();
  const cover = (ref: MbrTrdRef | undefined) => {
    if (ref) covered.add(ref.path.split(".").slice(0, 4).join("."));
  };
  for (const s of rec.sections) for (const b of s.blocks) {
    b.params.forEach((p) => cover(p.trd));
    b.timeLimits.forEach((t) => cover(t.trd));
  }
  const out: TrdRequirement[] = [];
  for (const step of trd.steps) {
    if (!step.key) continue;
    for (const item of step.items) {
      if (item.collection !== "param" && item.collection !== "ipc") continue;
      const field = requirementField(item);
      if (!field) continue;
      if (covered.has(`uo.${step.key}.${item.collection}.${item.key}`)) continue;
      out.push({
        stepId: step.id,
        unitOp: step.key,
        stepLabel: step.label,
        collection: item.collection,
        itemKey: item.key,
        label: item.label,
        field,
        suggestedBlockIds: library.filter((b) => (b.unitOps.length === 0 || b.unitOps.includes(step.key!)) && [...b.params, ...b.timeLimits].some((p) => p.collection === item.collection && p.itemKey === item.key)).map((b) => b.id),
      });
    }
  }
  return out;
}

/**
 * Adds a block for a TRD requirement that has no step yet. With a library block, that block is placed (its rows pull the item); without
 * one, a block of the author's is made with a row for the item. The section for the unit operation is created when the record has none.
 */
export function addBlockForRequirement(
  project: Project,
  recordId: string,
  req: TrdRequirement,
  library: MbrLibraryBlock | undefined,
  actor: Actor,
  sectionIndex?: number,
  sectionTitle?: string,
): { project: Project; blockId: string } {
  let p = project;
  const rec = recOf(p, recordId);
  let section = rec.sections.find((s) => s.unitOp === req.unitOp);
  if (!section) {
    const r = addSection(p, recordId, { unitOp: req.unitOp, title: sectionTitle ?? req.stepLabel }, actor, sectionIndex);
    p = r.project;
    section = recOf(p, recordId).sections.find((s) => s.id === r.sectionId)!;
  }
  if (library) return addBlockFromLibrary(p, recordId, section.id, library, actor);
  const b = addCustomBlock(p, recordId, section.id, { title: req.label }, actor);
  const row = addParamRow(b.project, recordId, b.blockId, { label: req.label, ref: { collection: req.collection, itemKey: req.itemKey, field: req.field } }, actor);
  return { project: row.project, blockId: b.blockId };
}

export interface MbrOpenItem {
  kind: "not_decided" | "no_step" | "broken_reference" | "no_trd_value" | "sample_not_placed" | "sample_not_in_record" | "no_purpose" | "no_sections" | "trd_open" | "before_issue" | "hold_end_unset";
  where: string;
  text: string;
  blockId?: string;
  rowId?: string;
  /** sample_not_in_record: the plan point the record has no row for, and the sections that could take it (one section: "Add to <section>"). */
  pointId?: string;
  sectionIds?: string[];
  /** sample_not_in_record: the plan names no unit operation for the point, so any section could take it. */
  chooseWhere?: boolean;
}

const BEFORE_ISSUE = /(entered|completed|filled in)[^.]*before (the record is |the batch record is )?issu(e|ed)/i;

/**
 * Everything the record still leaves open, in document order. Information only. `trdTemplate` finds the template a TRD follows (see trdOpenItemsFor), so
 * the count of the TRD's open items here is the one the TRD itself shows.
 */
export function mbrOpenItems(project: Project, rec: MbrRecord, library: readonly MbrLibraryBlock[] = [], trdTemplate?: TrdTemplateFor): MbrOpenItem[] {
  const out: MbrOpenItem[] = [];
  // A record with no purpose or no steps is not "complete"; counting zero open items for it would read as "nothing left to do". An unknown
  // must stay visible, so the gaps that make a record empty are open items too.
  if (!rec.purpose?.trim()) out.push({ kind: "no_purpose", where: "Batch record", text: "No purpose entered" });
  if (!rec.sections.length) out.push({ kind: "no_sections", where: "Batch record", text: "No steps yet" });
  // A split record that does not say where the hold ends: nothing is chosen for the author, the entry stays at the top of Part 2 meanwhile.
  if (rec.split && !holdEntryInfo(project, rec).holdEndStepId) out.push({ kind: "hold_end_unset", where: "Split of the record", text: "Say at which step the hold ends" });
  // The record takes values from its TRD. While the TRD has open items, those values may still change, so the record says so (one line).
  const trd = trdOf(project, rec);
  const trdOpen = trd ? trdOpenItemsFor(project, trd, trdTemplate?.(trd)).length : 0;
  if (trd && trdOpen) out.push({ kind: "trd_open", where: `${trd.id}`, text: `The TRD still has ${trdOpen} open item${trdOpen === 1 ? "" : "s"}` });
  for (const s of rec.sections) for (const b of s.blocks) {
    // A step that says its value is "entered before issue" is a placeholder: the value is missing until someone enters it.
    for (const st of b.steps) if (BEFORE_ISSUE.test(st.text)) out.push({ kind: "before_issue", where: `${s.title}, ${b.title}`, text: "To be entered before issue", blockId: b.id });
    for (const r of b.params) {
      const where = `${s.title}, ${b.title}, ${r.label}`;
      if (r.studyPoint) continue;
      if (!r.choice || r.choice === "not_decided") out.push({ kind: "not_decided", where, text: "Not decided", blockId: b.id, rowId: r.id });
      else if (r.choice === "same_as_trd" && !r.mbrValue) out.push({ kind: "no_trd_value", where, text: "Same as TRD, but the TRD value is not held by the site", blockId: b.id, rowId: r.id });
    }
  }
  const onEntries = new Set(holdEntryInfo(project, rec).entries.flatMap((e) => e.samples.map((x) => x.pointId)));
  for (const s of rec.sections) for (const x of unplacedSamples(s, onEntries)) out.push({ kind: "sample_not_placed", where: `${s.title}, sample ${x.pointId}`, text: `No step names this sample (${x.test}): add the step where it is taken`, blockId: x.blockId, rowId: x.rowId });
  // The sampling plan asks for these samples and the record has no row for them. Counted as open items so that "nothing open" never hides a
  // sample of the plan; the Word and HTML open-items table prints the same two columns.
  for (const x of planPointsNotInRecord(project, rec)) {
    const titles = x.sectionIds.map((id) => rec.sections.find((s) => s.id === id)!.title);
    out.push({
      kind: "sample_not_in_record",
      where: x.chooseWhere ? "Choose where" : titles.length === 1 ? titles[0]! : `Choose where: ${titles.join(", ")}`,
      text: `In the sampling plan, not in this batch record: ${x.pointId} (${x.test})`,
      pointId: x.pointId,
      sectionIds: x.sectionIds,
      chooseWhere: x.chooseWhere,
    });
  }
  for (const q of trdRequirementsWithoutStep(rec, trdOf(project, rec), library)) out.push({ kind: "no_step", where: `${q.stepLabel}, ${q.label}`, text: "TRD requirement without a batch record step" });
  for (const x of brokenReferences(rec)) {
    const s = rec.sections.find((sec) => sec.id === x.sectionId)!;
    out.push({ kind: "broken_reference", where: s.title, text: "A step reference points to a step that was removed", blockId: x.blockId });
  }
  return out;
}
