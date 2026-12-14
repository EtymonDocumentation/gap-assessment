/** Process steps of the plan (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { type Actor, type PlanStep, type PointFlow, type Project, type SamplingPlan } from "@gap/process-model";
import { type ContentBundle } from "../gap/content";
import { stepGroups } from "../gap/scope";
import { SamplingError, nextId, log, planOf, assertValid, clean, type StepDraft } from "./core";
import { updatePoint } from "./points";
import { figureDataOf, pruneFigureData } from "./figure-data";

// ------------------------------------------------------------------ process steps and the flow

/**
 * Where a point sits is changed with one function so the diagram, the table and the keyboard all go the same way and every move is
 * change-logged. `null` means "Not on the diagram" (the flow is removed; the point keeps its other fields and its unit operation).
 * A step without a position is a normal state, so `at` may be left out.
 */
export function setPointFlow(project: Project, planId: string, pointId: string, flow: PointFlow | null, actor: Actor): Project {
  return updatePoint(project, planId, pointId, { flow: flow ? clean({ stepId: flow.stepId, at: flow.at, holdId: flow.holdId }) : undefined }, actor);
}

export function newStep(project: Project, plan: SamplingPlan, d: StepDraft): PlanStep {
  const label = (d.label ?? "").trim();
  if (!label) throw new SamplingError("The step needs a name");
  if (d.unitOp && plan.steps.some((s) => s.unitOp === d.unitOp)) throw new SamplingError(`${label} is already a step of this plan`);
  const taken = [...plan.steps.map((s) => s.id)];
  return clean({ id: nextId(project, "ST", plan.id, taken), unitOp: d.unitOp || undefined, label, notes: d.notes?.trim() || undefined }) as PlanStep;
}

/** Adds a step at the end (or at `index`). A catalog step names its unit operation and label; a custom step has only a label. */
export function addStep(project: Project, planId: string, draft: StepDraft, actor: Actor, index?: number): { project: Project; stepId: string } {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const step = newStep(next, plan, draft);
  plan.steps.splice(index === undefined ? plan.steps.length : Math.max(0, Math.min(index, plan.steps.length)), 0, step);
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_step_add", path: `sampling.${planId}.${step.id}`, detail: `Process step ${step.id} added to ${planId}: ${step.label}`, after: step });
  return { project: next, stepId: step.id };
}

/**
 * Where a ticked catalog step goes in the plan's list: in catalog process order relative to the catalog steps already there, so
 * ticking "Sterile filtration" after "Aseptic filling" still puts it before filling. It goes just before the first catalog step that
 * comes later in the process; if none does, just after the last one that comes earlier. Custom steps are never reordered (they have
 * no catalog position), and with no catalog step in the list yet the new one goes at the end.
 */
export function catalogInsertIndex(content: ContentBundle, steps: readonly Pick<PlanStep, "unitOp">[], unitOp: string): number {
  const seq = (uo: string) => content.catalog.unitOperations.find((u) => u.key === uo)?.sequence;
  const mine = seq(unitOp);
  if (mine === undefined) return steps.length;
  let lastEarlier = -1;
  for (let i = 0; i < steps.length; i++) {
    const other = steps[i]!.unitOp ? seq(steps[i]!.unitOp!) : undefined;
    if (other === undefined) continue;
    if (other > mine) return i;
    lastEarlier = i;
  }
  return lastEarlier < 0 ? steps.length : lastEarlier + 1;
}

/** Renames a custom step or edits the notes of any step. A catalog step keeps its catalog name. */
export interface StepPatch {
  label?: string;
  notes?: string;
  /** The lines of the step box in the flow figure (empty lines are dropped; an empty list clears the field). */
  figureText?: string[];
  /** Planned duration in hours; null clears it. */
  durationHours?: number | null;
  /** A sub-process id; null takes the step back into the main process. */
  subProcess?: string | null;
}

export function updateStep(project: Project, planId: string, stepId: string, patch: StepPatch, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const step = plan.steps.find((s) => s.id === stepId);
  if (!step) throw new SamplingError(`Step ${stepId} is not in plan ${planId}`);
  const before = structuredClone(step);
  if (patch.label !== undefined) {
    if (step.unitOp) throw new SamplingError("A step from the catalog keeps its catalog name. Use a custom step for a different name.");
    const label = patch.label.trim();
    if (!label) throw new SamplingError("The step needs a name");
    step.label = label;
  }
  if (patch.notes !== undefined) {
    if (patch.notes.trim()) step.notes = patch.notes.trim();
    else delete step.notes;
  }
  if (patch.figureText !== undefined) {
    const lines = patch.figureText.map((l) => l.trim()).filter(Boolean);
    if (lines.length) step.figureText = lines;
    else delete step.figureText;
  }
  if (patch.durationHours !== undefined) {
    if (patch.durationHours === null) delete step.durationHours;
    else if (Number.isFinite(patch.durationHours) && patch.durationHours >= 0) step.durationHours = patch.durationHours;
    else throw new SamplingError("The duration is a number of hours, zero or more");
  }
  if (patch.subProcess !== undefined) {
    if (patch.subProcess === null) delete step.subProcess;
    else step.subProcess = patch.subProcess;
  }
  if (JSON.stringify(before) === JSON.stringify(step)) return project;
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_step_update", path: `sampling.${planId}.${stepId}`, detail: `Process step ${stepId} of ${planId} edited`, before, after: structuredClone(step) });
  return next;
}

/** Moves a step one place earlier or later. The diagram and the points table follow the new order at once. */
export function moveStep(project: Project, planId: string, stepId: string, direction: "up" | "down", actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const i = plan.steps.findIndex((s) => s.id === stepId);
  if (i < 0) throw new SamplingError(`Step ${stepId} is not in plan ${planId}`);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= plan.steps.length) return project;
  const before = plan.steps.map((s) => s.id);
  [plan.steps[i], plan.steps[j]] = [plan.steps[j]!, plan.steps[i]!];
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_step_move", path: `sampling.${planId}.${stepId}`, detail: `Process step ${stepId} of ${planId} moved ${direction}`, before: { order: before }, after: { order: plan.steps.map((s) => s.id) } });
  return next;
}

/**
 * Removes a step. A step that still holds samples is removed only when the person has chosen what happens to them: they move to
 * "Not on the diagram" (nothing is deleted, and the log lists which points moved). Without that choice the call is refused.
 */
export function removeStep(project: Project, planId: string, stepId: string, actor: Actor, opts: { movePointsToTray?: boolean } = {}): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const step = plan.steps.find((s) => s.id === stepId);
  if (!step) throw new SamplingError(`Step ${stepId} is not in plan ${planId}`);
  const held = plan.points.filter((p) => p.flow?.stepId === stepId);
  if (held.length && !opts.movePointsToTray) throw new SamplingError(`${held.length} sample${held.length === 1 ? "" : "s"} sit on ${step.label}. Choose to move them to "Not on the diagram" first.`);
  const beforeFigure = figureDataOf(plan);
  plan.steps = plan.steps.filter((s) => s.id !== stepId);
  for (const p of held) {
    delete p.flow;
    p.updatedAt = actor.at;
  }
  const pruned = pruneFigureData(plan, new Set([stepId]), actor.at);
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, {
    action: "sampling_step_remove",
    path: `sampling.${planId}.${stepId}`,
    detail: `Process step ${stepId} removed from ${planId}: ${step.label}${held.length ? ` (${held.map((p) => p.id).join(", ")} moved to Not on the diagram)` : ""}${pruned.length ? `; figure data removed with it: ${pruned.join("; ")}` : ""}`,
    before: { step, points: held.map((p) => p.id), ...(pruned.length ? { figure: beforeFigure } : {}) },
  });
  return next;
}

/** The steps the project scope has in scope now, in process order: the source of the one-time copy and of "Copy steps from the project scope". */
export function projectScopeSteps(content: ContentBundle, project: Project): StepDraft[] {
  const seq = (uo: string) => content.catalog.unitOperations.find((u) => u.key === uo)?.sequence ?? 999;
  return stepGroups(content, project)
    .flatMap((g) => g.steps)
    .filter((s) => s.state === "included")
    .sort((a, b) => seq(a.uo) - seq(b.uo))
    .map((s) => ({ unitOp: s.uo, label: s.label }));
}

/**
 * Copies the project scope's steps into the plan, on request. The plan's steps stay its own: nothing written here changes the gap
 * Scope, and later Scope changes do not touch the plan.
 *  - "append" adds the scope steps the plan does not have yet, at the end (steps already present are skipped, so nothing doubles).
 *  - "replace" makes the plan's list the scope list. A plan step that matches keeps its id and its samples; a step that is not in the
 *    scope (including a custom step) is removed and its samples move to "Not on the diagram", which the log records.
 */
export function copyStepsFromScope(project: Project, planId: string, scopeSteps: StepDraft[], mode: "replace" | "append", actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const before = structuredClone(plan.steps);
  const moved: string[] = [];
  const pruned: string[] = [];
  if (mode === "append") {
    for (const d of scopeSteps) if (!plan.steps.some((s) => s.unitOp === d.unitOp)) plan.steps.push(newStep(next, plan, d));
  } else {
    const kept = new Map(plan.steps.filter((s) => s.unitOp).map((s) => [s.unitOp!, s]));
    const list: PlanStep[] = [];
    for (const d of scopeSteps) list.push(kept.get(d.unitOp ?? "") ?? newStep(next, { ...plan, steps: [...plan.steps, ...list] }, d));
    const keepIds = new Set(list.map((s) => s.id));
    for (const p of plan.points) {
      if (p.flow && !keepIds.has(p.flow.stepId)) {
        moved.push(p.id);
        delete p.flow;
        p.updatedAt = actor.at;
      }
    }
    const gone = new Set(plan.steps.filter((s) => !keepIds.has(s.id)).map((s) => s.id));
    plan.steps = list;
    pruned.push(...pruneFigureData(plan, gone, actor.at));
  }
  if (JSON.stringify(before) === JSON.stringify(plan.steps) && !pruned.length) return project;
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, {
    action: "sampling_steps_copy",
    path: `sampling.${planId}`,
    detail: `Process steps of ${planId} ${mode === "append" ? "added from" : "replaced by"} the project scope${moved.length ? ` (${moved.join(", ")} moved to Not on the diagram)` : ""}${pruned.length ? `; figure data removed with the steps: ${pruned.join("; ")}` : ""}`,
    before: { steps: before },
    after: { steps: structuredClone(plan.steps), ...(moved.length ? { movedToTray: moved } : {}) },
  });
  return next;
}

