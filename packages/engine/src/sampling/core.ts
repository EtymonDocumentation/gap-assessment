/** Shared helpers of the sampling plan edits: ids, change log, lookups, input types (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { samplingPlanSchema, type Actor, type AgencyRequest, type ChangeEvent, type PointFlow, type Project, type SamplingBatch, type SamplingPlan, type SamplingPoint, type SamplingType, type SubsectionBlock, type SubsectionOrigin } from "@gap/process-model";
import { snapshotResult } from "@gap/sampling";
import { nextId as issueId } from "../shared/ids";

export class SamplingError extends Error {}

/** What a person types for a new point. Only the unit operation is needed to start (the study type is chosen next); the rest can follow. */
export interface PointDraft {
  unitOp: string;
  type?: SamplingType;
  attribute?: string;
  typeLabel?: string;
  materialType?: string;
  origin?: SamplingPoint["origin"];
  /** Place the new point on a step of the plan (the unit operation then follows the step). Without it the point is "Not on the diagram". */
  flow?: PointFlow;
}

/** Fields of a point a person can change (the id, the origin and the time stamps cannot). */
export type PointPatch = Partial<Omit<SamplingPoint, "id" | "origin" | "createdAt" | "updatedAt">>;
export type PlanPatch = Partial<Pick<SamplingPlan, "title" | "notes" | "batchRationale" | "noAgencyRequests" | "askSampleMethod">>;
export type AgencyRequestInput = Omit<AgencyRequest, "id" | "createdAt" | "updatedAt">;
export type AgencyRequestPatch = Partial<AgencyRequestInput>;
export interface SubsectionInput {
  title: string;
  blocks: SubsectionBlock[];
  placement: string;
  includeInCmo?: boolean;
  origin?: SubsectionOrigin;
}
export type SubsectionPatch = Partial<Pick<SubsectionInput, "title" | "blocks" | "placement" | "includeInCmo">>;
export type BatchPatch = Partial<Omit<SamplingBatch, "id">>;

/** Next id of a kind inside a plan. Ids are never reused: an id that only survives in the change log still counts as taken. */
export function nextId(project: Project, prefix: "SPL" | "B" | "SP" | "AR" | "CS" | "ST" | "HD" | "TT" | "SB", planId: string | undefined, existing: readonly string[]): string {
  const taken: (string | undefined)[] = [...existing];
  for (const ev of project.changeLog) {
    const parts = (ev.path ?? "").split(".");
    if (parts[0] !== "sampling") continue;
    if (prefix === "SPL") taken.push(parts[1]);
    else if (parts[1] === planId) taken.push(parts[2]);
  }
  return issueId(prefix, taken);
}

export function log(project: Project, actor: Actor, ev: Omit<ChangeEvent, "at" | "by">): void {
  project.changeLog.push({ at: actor.at, by: actor.name, ...ev });
}

export function planOf(project: Project, planId: string): SamplingPlan {
  const plan = project.sampling.plans.find((p) => p.id === planId);
  if (!plan) throw new SamplingError(`Sampling plan ${planId} does not exist`);
  return plan;
}

/** The plan must still satisfy its schema (report-only rule, unique ids, points on real batches). The first problem is shown. */
export function assertValid(plan: SamplingPlan): void {
  const r = samplingPlanSchema.safeParse(plan);
  if (!r.success) throw new SamplingError(r.error.issues[0]?.message ?? "The plan is not valid");
}

/** Re-records the arithmetic note of every point that uses a method (lot sizes or the batch list changed). */
export function refreshResults(plan: SamplingPlan, at: string): void {
  for (const p of plan.points) {
    if (p.sampleSize.method) p.sampleSize.result = snapshotResult(plan, p, at);
    else delete p.sampleSize.result;
  }
}

export const clean = <T extends object>(o: T): T => {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
};


/** A step to put on a plan: a catalog unit operation (key and its label) or a custom step (label only). */
export interface StepDraft {
  unitOp?: string;
  label: string;
  notes?: string;
}

