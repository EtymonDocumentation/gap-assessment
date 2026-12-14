/** Sampling point edits (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { type Actor, type DesignLoadout, type Project, type SamplingPoint } from "@gap/process-model";
import { applyLoadout, snapshotResult, unitOpForStep, type LoadoutMode } from "@gap/sampling";
import { type PointSuggestion } from "./sampling-seed";
import { SamplingError, type PointDraft, type PointPatch, nextId, log, planOf, assertValid, clean } from "./core";

// ------------------------------------------------------------------ points

function newPoint(id: string, draft: PointDraft, at: string): SamplingPoint {
  return clean({
    id,
    origin: draft.origin ?? { kind: "manual" },
    type: draft.type,
    typeLabel: draft.typeLabel?.trim() || undefined,
    unitOp: draft.unitOp,
    flow: draft.flow ? clean({ stepId: draft.flow.stepId, at: draft.flow.at }) : undefined,
    attribute: (draft.attribute ?? "").trim(),
    materialType: draft.materialType?.trim() || undefined,
    timing: { options: [] },
    sampleSize: { inputs: {} },
    rationale: "",
    // Every batch is the starting scope of a point; narrowing it is a choice the person makes in the editor.
    appliesTo: "all",
    sourceIds: [],
    createdAt: at,
    updatedAt: at,
  } as SamplingPoint);
}

export function addPoint(project: Project, planId: string, draft: PointDraft, actor: Actor): { project: Project; pointId: string } {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  // A point placed on a step takes the step's unit operation, so everything that reads `unitOp` agrees with the diagram.
  const step = draft.flow ? plan.steps.find((s) => s.id === draft.flow!.stepId) : undefined;
  if (draft.flow && !step) throw new SamplingError(`Step ${draft.flow.stepId} is not in plan ${planId}`);
  const unitOp = step ? unitOpForStep(step) : draft.unitOp;
  if (!unitOp) throw new SamplingError("Choose the process step the point belongs to");
  const id = nextId(next, "SP", planId, plan.points.map((p) => p.id));
  const point = newPoint(id, { ...draft, unitOp }, actor.at);
  plan.points.push(point);
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, {
    action: "sampling_point_add",
    path: `sampling.${planId}.${id}`,
    detail: `Point ${id} added to ${planId}${point.attribute ? `: ${point.attribute}` : ""}${point.origin.kind === "seeded" ? " (from a suggestion)" : ""}`,
    after: point,
  });
  return { project: next, pointId: id };
}

/** Accepting a suggestion adds an incomplete point that remembers where it came from (item path, gap ids, validation activity). */
export function acceptSuggestion(project: Project, planId: string, s: PointSuggestion, actor: Actor): { project: Project; pointId: string } {
  const existing = planOf(project, planId).points.find((p) => p.origin.kind === "seeded" && p.origin.suggestionKey === s.id);
  if (existing) throw new SamplingError(`Point ${existing.id} was already added from this suggestion`);
  // A suggestion belongs to one catalog step. When the plan has that step, the point starts on it with the position NOT set
  // (the suggestion says nothing about before / during / after); otherwise it starts under "Not on the diagram".
  const onStep = planOf(project, planId).steps.find((st) => st.unitOp === s.uo);
  return addPoint(
    project,
    planId,
    {
      unitOp: s.uo,
      ...(onStep ? { flow: { stepId: onStep.id } } : {}),
      ...(s.type ? { type: s.type } : {}),
      attribute: s.attribute,
      ...(s.materialType ? { materialType: s.materialType } : {}),
      origin: clean({ kind: "seeded" as const, suggestionKey: s.id, itemPath: s.itemPath, gapIds: [...s.gapIds], validationActivity: s.validationActivity }),
    },
    actor,
  );
}

export function updatePoint(project: Project, planId: string, pointId: string, patch: PointPatch, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const i = plan.points.findIndex((p) => p.id === pointId);
  if (i < 0) throw new SamplingError(`Point ${pointId} is not in plan ${planId}`);
  const before = plan.points[i]!;
  const merged = clean({ ...structuredClone(before), ...structuredClone(patch) } as SamplingPoint);
  // Optional fields given as undefined are removed, so "clear the locations" really clears it (no stored default).
  for (const k of Object.keys(patch) as (keyof PointPatch)[]) if (patch[k] === undefined) delete (merged as unknown as Record<string, unknown>)[k];
  // Keep `unitOp` in step with the diagram: a point on a step carries that step's unit operation (custom steps: UNIT_OP_CUSTOM_STEP).
  const onStep = merged.flow ? plan.steps.find((s) => s.id === merged.flow!.stepId) : undefined;
  if (onStep) merged.unitOp = unitOpForStep(onStep);
  plan.points[i] = merged;
  assertValid(plan);
  // The arithmetic note is taken after validation, from the point as it will be stored.
  const stored = plan.points[i]!;
  if (stored.sampleSize.method) stored.sampleSize.result = snapshotResult(plan, stored, actor.at);
  else delete stored.sampleSize.result;
  const keep = (p: SamplingPoint) => JSON.stringify({ ...p, updatedAt: undefined, sampleSize: { ...p.sampleSize, result: undefined } });
  if (keep(before) === keep(stored)) return project;
  stored.updatedAt = actor.at;
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_point_update", path: `sampling.${planId}.${pointId}`, detail: `Point ${pointId} of ${planId} edited`, before, after: structuredClone(stored) });
  return next;
}

/**
 * Applies a study-design load-out to a mixing point. "replace" swaps the design (the change log keeps the old one); "append" adds the
 * load-out's runs after the existing ones. The load-out only fills a shape; the person edits or ignores it afterwards.
 */
export function applyDesignLoadout(project: Project, planId: string, pointId: string, loadout: DesignLoadout, mode: LoadoutMode, actor: Actor): Project {
  const plan = planOf(project, planId);
  const point = plan.points.find((p) => p.id === pointId);
  if (!point) throw new SamplingError(`Point ${pointId} is not in plan ${planId}`);
  if (point.type !== "mixing_homogeneity") throw new SamplingError("A study design applies to mixing / homogeneity points only");
  const design = applyLoadout(point.detail?.mixing?.design, loadout, mode);
  return updatePoint(project, planId, pointId, { detail: { ...point.detail, mixing: { ...point.detail?.mixing, design } } }, actor);
}

export function removePoint(project: Project, planId: string, pointId: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const point = plan.points.find((p) => p.id === pointId);
  if (!point) throw new SamplingError(`Point ${pointId} is not in plan ${planId}`);
  // A subsection placed inside the point would lose its place (and a silent move would change what a reader sees), so the person moves it first.
  const inside = plan.subsections.filter((s) => s.placement === `in_point:${pointId}`);
  if (inside.length) throw new SamplingError(`Subsection ${inside.map((s) => s.id).join(", ")} is placed inside point ${pointId}. Move it before removing the point.`);
  plan.points = plan.points.filter((p) => p.id !== pointId);
  // A point that shared a port with the removed one no longer does: the plan would otherwise name a point that is gone.
  for (const q of plan.points) {
    const sh = q.method?.shared;
    if (sh?.pointIds?.includes(pointId)) {
      sh.pointIds = sh.pointIds.filter((x) => x !== pointId);
      if (!sh.pointIds.length) delete sh.pointIds;
    }
  }
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_point_remove", path: `sampling.${planId}.${pointId}`, detail: `Point ${pointId} removed from ${planId}${point.attribute ? `: ${point.attribute}` : ""}`, before: point });
  return next;
}

