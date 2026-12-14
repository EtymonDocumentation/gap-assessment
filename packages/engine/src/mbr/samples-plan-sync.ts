/** Sample rows copied from the sampling plan, their steps, notices, and plan points the record leaves out (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { UNIT_OP_CUSTOM_STEP, UNIT_OP_NONE, type Actor, type MbrBlock, type MbrLibraryBlock, type MbrRecord, type MbrSampleRow, type MbrSection, type Project, type SamplingPlan, type SamplingPoint } from "@gap/process-model";
import { MbrError, text, clean, type IdIssuer, sectionOf, blockLoc, rowPath, planOf } from "./core";
import { sampleMomentKey, samplesWords } from "./sample-moments";
import { holdEntryInfo } from "./split-state";
import { mutate } from "./mutate";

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

export function sampleRow(plan: SamplingPlan, p: SamplingPoint, id: string): MbrSampleRow {
  return { id, planId: plan.id, pointId: p.id, ...sampleFieldsOf(plan, p) };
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

