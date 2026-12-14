/** Batch edits (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { type Actor, type Project, type SamplingBatch } from "@gap/process-model";
import { SamplingError, type BatchPatch, nextId, log, planOf, assertValid, refreshResults, clean } from "./core";

// ------------------------------------------------------------------ batches

export function addBatch(project: Project, planId: string, input: BatchPatch & { label: string }, actor: Actor): { project: Project; batchId: string } {
  const label = (input.label ?? "").trim();
  if (!label) throw new SamplingError("The batch needs a label");
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const id = nextId(next, "B", planId, plan.batches.map((b) => b.id));
  const batch: SamplingBatch = clean({ id, label, plannedLotSizeUnits: input.plannedLotSizeUnits, batchSize: input.batchSize, batchSizeUnit: input.batchSizeUnit?.trim() || undefined, notes: input.notes?.trim() || undefined });
  plan.batches.push(batch);
  assertValid(plan);
  refreshResults(plan, actor.at);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_batch_add", path: `sampling.${planId}.${id}`, detail: `Batch ${id} added to ${planId}: ${label}`, after: batch });
  return { project: next, batchId: id };
}

export function updateBatch(project: Project, planId: string, batchId: string, patch: BatchPatch, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const batch = plan.batches.find((b) => b.id === batchId);
  if (!batch) throw new SamplingError(`Batch ${batchId} is not in plan ${planId}`);
  const before = structuredClone(batch);
  if ("label" in patch) {
    const label = (patch.label ?? "").trim();
    if (!label) throw new SamplingError("The batch needs a label");
    batch.label = label;
  }
  for (const k of ["plannedLotSizeUnits", "batchSize"] as const) if (k in patch) (patch[k] === undefined ? delete batch[k] : (batch[k] = patch[k] as never));
  for (const k of ["batchSizeUnit", "notes"] as const) if (k in patch) (patch[k]?.trim() ? (batch[k] = patch[k]!.trim()) : delete batch[k]);
  assertValid(plan);
  if (JSON.stringify(before) === JSON.stringify(batch)) return project;
  refreshResults(plan, actor.at);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_batch_update", path: `sampling.${planId}.${batchId}`, detail: `Batch ${batchId} of ${planId} edited`, before, after: structuredClone(batch) });
  return next;
}

export function removeBatch(project: Project, planId: string, batchId: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const batch = plan.batches.find((b) => b.id === batchId);
  if (!batch) throw new SamplingError(`Batch ${batchId} is not in plan ${planId}`);
  // A point that names this batch alone would silently apply to nothing (or, worse, to all), so the person must move it first.
  const only = plan.points.filter((p) => p.appliesTo !== "all" && p.appliesTo.length === 1 && p.appliesTo[0] === batchId);
  if (only.length) throw new SamplingError(`Point ${only.map((p) => p.id).join(", ")} applies only to ${batch.label}. Change it before removing the batch.`);
  plan.batches = plan.batches.filter((b) => b.id !== batchId);
  for (const p of plan.points) if (p.appliesTo !== "all") p.appliesTo = p.appliesTo.filter((id) => id !== batchId);
  refreshResults(plan, actor.at);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_batch_remove", path: `sampling.${planId}.${batchId}`, detail: `Batch ${batchId} removed from ${planId}: ${batch.label}`, before: batch });
  return next;
}

