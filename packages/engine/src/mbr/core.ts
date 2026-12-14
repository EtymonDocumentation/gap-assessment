/** Shared helpers of the batch record edits: ids, change log, lookups (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { mbrRecordSchema, type Actor, type ChangeEvent, type MbrBlock, type MbrRecord, type MbrSection, type Project, type SamplingPlan, type TrdDocument } from "@gap/process-model";

export class MbrError extends Error {}

export type Ev = Omit<ChangeEvent, "at" | "by">;
type Prefix = "SC" | "BL" | "ST" | "R";
const WIDTH: Record<Prefix, number> = { SC: 2, BL: 3, ST: 4, R: 4 };

export const text = (v: string | undefined | null) => (v ?? "").trim();
export const clean = <T extends object>(o: T): T => {
  for (const k of Object.keys(o)) if ((o as Record<string, unknown>)[k] === undefined) delete (o as Record<string, unknown>)[k];
  return o;
};

export function log(project: Project, actor: Actor, ev: Ev): void {
  project.changeLog.push({ at: actor.at, by: actor.name, ...ev });
}

export function recOf(project: Project, id: string): MbrRecord {
  const r = project.mbr.records.find((x) => x.id === id);
  if (!r) throw new MbrError(`Batch record ${id} does not exist`);
  return r;
}

export function assertValid(r: MbrRecord): void {
  const res = mbrRecordSchema.safeParse(r);
  if (!res.success) throw new MbrError(res.error.issues[0]?.message ?? "The batch record is not valid");
}

// ------------------------------------------------------------------ ids

/**
 * Hands out ids that were never used in the record. An id that survives only in the change log (a removed block, step or row) still
 * counts as taken, so a cross-reference to a removed step can never point at a new, different step later.
 */
export type IdIssuer = (p: Prefix) => string;

export function issuerFor(project: Project, rec: MbrRecord | undefined, recordId: string): IdIssuer {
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

export function nextRecordId(project: Project): string {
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


// ------------------------------------------------------------------ lookups

export function sectionOf(rec: MbrRecord, id: string): MbrSection {
  const s = rec.sections.find((x) => x.id === id);
  if (!s) throw new MbrError(`Section ${id} is not in ${rec.id}`);
  return s;
}

export function blockLoc(rec: MbrRecord, blockId: string): { section: MbrSection; block: MbrBlock; index: number } {
  for (const section of rec.sections) {
    const index = section.blocks.findIndex((b) => b.id === blockId);
    if (index >= 0) return { section, block: section.blocks[index]!, index };
  }
  throw new MbrError(`Block ${blockId} is not in ${rec.id}`);
}

export const rowPath = (rec: MbrRecord, section: MbrSection, block: MbrBlock, rowId?: string) => ["mbr", rec.id, section.id, block.id, ...(rowId ? [rowId] : [])].join(".");

export const trdOf = (project: Project, rec: MbrRecord): TrdDocument | undefined => (rec.trdId ? project.trd.documents.find((d) => d.id === rec.trdId) : undefined);
export const planOf = (project: Project, rec: MbrRecord): SamplingPlan | undefined => (rec.planId ? project.sampling.plans.find((p) => p.id === rec.planId) : undefined);

