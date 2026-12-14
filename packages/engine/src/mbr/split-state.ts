/** The split state: parts, hold suggestions and entries, and keeping a split valid after an edit (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type MbrBlock, type MbrSampleMoment, type MbrRecord, type MbrSampleRow, type MbrSplit, type MbrStep, type MbrSection, type MbrTimeLimit, type PlanHold, type Project, type SamplingPlan } from "@gap/process-model";
import { text, log, planOf } from "./core";
import { sampleMomentKey, samplesWords } from "./sample-moments";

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
export function takeHoldSteps(rec: MbrRecord, plan: SamplingPlan, holdId: string): NonNullable<MbrSplit["moved"]> {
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
export function putBackHoldSteps(rec: MbrRecord): void {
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
export function keepSplitValid(rec: MbrRecord): string | undefined {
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

