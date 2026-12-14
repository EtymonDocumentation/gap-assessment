/** Record lifecycle: create, update, include-anyway, delete (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrLibraryBlock, type MbrRecord, type Project } from "@gap/process-model";
import { MbrError, text, clean, log, recOf, assertValid, issuerFor, nextRecordId } from "./core";
import { mutate } from "./mutate";
import { placeSampleSteps } from "./samples-plan-sync";
import { instantiateBlock } from "./blocks";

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

