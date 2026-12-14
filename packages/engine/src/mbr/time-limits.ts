/** Time limits and their targets (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrRecord, type MbrTimeLimit, type Project } from "@gap/process-model";
import { MbrError, text, clean, blockLoc, rowPath, trdOf } from "./core";
import { mutate } from "./mutate";
import { trdRowFor } from "./blocks";
import { type TrdRowRef } from "./params-trd-sync";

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

