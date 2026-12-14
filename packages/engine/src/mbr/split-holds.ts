/** Split into Part 1 and Part 2: split, merge and split edits (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrSplit, type Project, type SamplingPlan } from "@gap/process-model";
import { MbrError, text, clean, log, planOf } from "./core";
import { partTwoSteps, takeHoldSteps, putBackHoldSteps } from "./split-state";
import { mutate } from "./mutate";
import { numberSteps } from "./steps";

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

