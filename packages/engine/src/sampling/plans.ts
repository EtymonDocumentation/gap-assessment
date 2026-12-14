/** Plan lifecycle, design review, study equipment (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { PPQ_READINESS_ITEMS, REVIEW_RESPONSES, REVIEW_RESPONSE_LABEL, type Actor, type PlanDesign, type ReadinessEntry, type ReviewAnswer, type ReviewResponse, type Project, type SamplingPlan, type StudyEquipment } from "@gap/process-model";
import { reviewCheck } from "@gap/sampling";
import { SamplingError, type PlanPatch, nextId, log, planOf, assertValid, clean, type StepDraft } from "./core";
import { newStep } from "./steps";

// ------------------------------------------------------------------ plans


export function createPlan(project: Project, input: { title: string; notes?: string; steps?: StepDraft[] }, actor: Actor): { project: Project; planId: string } {
  const title = (input.title ?? "").trim();
  if (!title) throw new SamplingError("The plan needs a title");
  const next = structuredClone(project);
  const id = nextId(next, "SPL", undefined, next.sampling.plans.map((p) => p.id));
  const plan: SamplingPlan = clean({
    id,
    title,
    status: "draft",
    notes: input.notes?.trim() || undefined,
    steps: [],
    batches: [],
    batchRationale: "",
    parties: [],
    agencyRequests: [],
    points: [],
    subsections: [],
    createdAt: actor.at,
    updatedAt: actor.at,
  } as SamplingPlan);
  // The one-time copy of the project scope (or whatever the caller passes). After this the plan's steps are its own.
  for (const d of input.steps ?? []) plan.steps.push(newStep(next, plan, d));
  assertValid(plan);
  next.sampling.plans.push(plan);
  log(next, actor, { action: "sampling_plan_add", path: `sampling.${id}`, detail: `Sampling plan ${id}: ${title}${plan.steps.length ? ` (${plan.steps.length} process steps)` : ""}`, after: { id, title, ...(plan.steps.length ? { steps: plan.steps } : {}) } });
  return { project: next, planId: id };
}

export function updatePlan(project: Project, planId: string, patch: PlanPatch, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  if ("noAgencyRequests" in patch) {
    if (patch.noAgencyRequests && plan.agencyRequests.length) throw new SamplingError("Remove the agency requests before saying there are none.");
    const v = patch.noAgencyRequests ? true : undefined;
    if (plan.noAgencyRequests !== v) {
      before.noAgencyRequests = plan.noAgencyRequests ?? false;
      after.noAgencyRequests = v ?? false;
      if (v) plan.noAgencyRequests = true;
      else delete plan.noAgencyRequests;
    }
  }
  if ("askSampleMethod" in patch) {
    // The optional practice "ask how each sample is taken": stored only when on, so an old plan and an unset switch look the same.
    const v = patch.askSampleMethod ? true : undefined;
    if (plan.askSampleMethod !== v) {
      before.askSampleMethod = plan.askSampleMethod ?? false;
      after.askSampleMethod = v ?? false;
      if (v) plan.askSampleMethod = true;
      else delete plan.askSampleMethod;
    }
  }
  for (const k of ["title", "notes", "batchRationale"] as const) {
    if (!(k in patch)) continue;
    const v = typeof patch[k] === "string" ? (patch[k] as string).trim() : patch[k];
    if (k === "title" && !v) throw new SamplingError("The plan needs a title");
    if ((plan[k] ?? "") === (v ?? "")) continue;
    before[k] = plan[k] ?? "";
    after[k] = v ?? "";
    if (k === "notes" && !v) delete plan.notes;
    else (plan as unknown as Record<string, unknown>)[k] = v;
  }
  if (!Object.keys(after).length) return project;
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}`, detail: `Sampling plan ${planId} edited`, before, after });
  return next;
}

/**
 * The PPQ design decisions of the approval memo (bracketing, rework, engineering batch, freeze rule, sampling after PPQ). Text is
 * trimmed and an emptied field is removed, so "not stated" stays visible in the document. No answer is ever filled in by the tool.
 */
export function updatePlanDesign(project: Project, planId: string, patch: PlanDesign, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const cur: PlanDesign = plan.design ?? {};
  const merged: PlanDesign = { ...cur };
  for (const k of ["bracketing", "rework", "freezeRule", "postPpq"] as const) {
    if (!(k in patch)) continue;
    const v = patch[k]?.trim();
    if (v) merged[k] = v;
    else delete merged[k];
  }
  if ("engineeringBatch" in patch) {
    const d = patch.engineeringBatch?.decision;
    const n = patch.engineeringBatch?.note?.trim();
    if (d || n) merged.engineeringBatch = { ...(d ? { decision: d } : {}), ...(n ? { note: n } : {}) };
    else delete merged.engineeringBatch;
  }
  if (JSON.stringify(merged) === JSON.stringify(cur)) return project;
  if (Object.keys(merged).length) plan.design = merged;
  else delete plan.design;
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}.design`, detail: `PPQ design decisions of ${planId} edited`, before: { design: cur }, after: { design: merged } });
  return next;
}

/** One line of the readiness checklist before PPQ. No status = unknown; the tool never marks anything complete by itself. */
export function setReadiness(project: Project, planId: string, key: string, patch: Pick<ReadinessEntry, "status" | "note">, actor: Actor): Project {
  if (!PPQ_READINESS_ITEMS.some((i) => i.key === key)) throw new SamplingError(`Unknown readiness item ${key}`);
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const list = plan.readiness ?? [];
  const cur = list.find((e) => e.key === key);
  const note = patch.note?.trim();
  const entry: ReadinessEntry = { key, ...(patch.status ? { status: patch.status } : {}), ...(note ? { note } : {}) };
  const empty = !entry.status && !entry.note;
  if (JSON.stringify(cur ?? { key }) === JSON.stringify(empty ? { key } : entry)) return project;
  const rest = list.filter((e) => e.key !== key);
  const label = PPQ_READINESS_ITEMS.find((i) => i.key === key)!.label;
  plan.readiness = empty ? rest : [...rest, entry].sort((a, b) => PPQ_READINESS_ITEMS.findIndex((i) => i.key === a.key) - PPQ_READINESS_ITEMS.findIndex((i) => i.key === b.key));
  if (!plan.readiness.length) delete plan.readiness;
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}.readiness.${key}`, detail: `Readiness item "${label}" of ${planId} edited`, before: { readiness: cur?.status ?? "" }, after: { readiness: entry.status ?? "" } });
  return next;
}

// ------------------------------------------------------------------ design review (plan format 1.7.0)

/** Drops the empty parts of the design review so a plan nobody reviewed looks like an old plan (and its file does not change). */
function tidyReview(plan: SamplingPlan): void {
  const r = plan.designReview;
  if (!r) return;
  if (r.answers && !Object.keys(r.answers).length) delete r.answers;
  if (r.off && !Object.keys(r.off).length) delete r.off;
  if (r.volumeFlagPercent === undefined) delete r.volumeFlagPercent;
  if (r.studyEquipment && r.studyEquipment.used === undefined && !r.studyEquipment.items.length) delete r.studyEquipment;
  if (!Object.keys(r).length) delete plan.designReview;
}

/**
 * The team's answer to one design-review question. The answer keeps the reason (optional), who answered, when, and the fingerprint of the
 * facts the question was based on, so a later change of those facts reads "look again" instead of silently keeping an old answer.
 */
export function answerReview(project: Project, planId: string, key: string, input: { response: ReviewResponse; reason?: string; factsFingerprint: string }, actor: Actor): Project {
  if (!key.trim()) throw new SamplingError("A review answer needs the question it answers");
  if (!REVIEW_RESPONSES.includes(input.response)) throw new SamplingError(`Unknown review answer ${input.response}`);
  if (!input.factsFingerprint) throw new SamplingError("A review answer needs the facts it was based on");
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const reason = input.reason?.trim();
  const answer: ReviewAnswer = { response: input.response, ...(reason ? { reason } : {}), by: actor.name, at: actor.at, factsFingerprint: input.factsFingerprint };
  const cur = plan.designReview?.answers?.[key];
  if (cur && cur.response === answer.response && (cur.reason ?? "") === (reason ?? "") && cur.factsFingerprint === answer.factsFingerprint) return project;
  plan.designReview = { ...plan.designReview, answers: { ...plan.designReview?.answers, [key]: answer } };
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}.designReview.${key}`, detail: `Design review question ${key} of ${planId} answered: ${REVIEW_RESPONSE_LABEL[answer.response]}`, ...(cur ? { before: { answer: cur } } : {}), after: { answer } });
  return next;
}

/** Takes an answer back, so the question reads unanswered again. The old answer stays in the change log. */
export function clearReviewAnswer(project: Project, planId: string, key: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const cur = plan.designReview?.answers?.[key];
  if (!cur) return project;
  delete plan.designReview!.answers![key];
  tidyReview(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}.designReview.${key}`, detail: `Design review answer ${key} of ${planId} cleared`, before: { answer: cur }, after: {} });
  return next;
}

/** Switches one check off (or on again) for this plan. The optional reason is kept; "possibilities, not rules": the check can come back any time. */
export function setReviewCheckOff(project: Project, planId: string, checkId: string, off: boolean, reason: string | undefined, actor: Actor): Project {
  if (!reviewCheck(checkId)) throw new SamplingError(`Unknown design review check ${checkId}`);
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const cur = plan.designReview?.off?.[checkId];
  const why = reason?.trim() ?? "";
  if (off ? cur === why : cur === undefined) return project;
  const nextOff = { ...plan.designReview?.off };
  if (off) nextOff[checkId] = why;
  else delete nextOff[checkId];
  plan.designReview = { ...plan.designReview, off: nextOff };
  tidyReview(plan);
  plan.updatedAt = actor.at;
  log(next, actor, {
    action: "sampling_plan_update",
    path: `sampling.${planId}.designReview.off.${checkId}`,
    detail: `Design review check ${checkId} of ${planId} switched ${off ? "off" : "on"}${off && why ? `: ${why}` : ""}`,
    before: { off: cur !== undefined ? { reason: cur } : false },
    after: { off: off ? { reason: why } : false },
  });
  return next;
}

/**
 * "Is any equipment used only to take PPQ samples?" and the list of that equipment (check A5). Replaces the whole value; text is trimmed and
 * an item may name a step and samples only of this plan. Unanswered stays unanswered (`used` absent).
 */
export function setStudyEquipment(project: Project, planId: string, value: StudyEquipment | undefined, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const cur = plan.designReview?.studyEquipment;
  let cleaned: StudyEquipment | undefined;
  if (value) {
    const ids = new Set<string>();
    const stepIds = new Set(plan.steps.map((s) => s.id));
    const pointIds = new Set(plan.points.map((p) => p.id));
    const items = value.items.map((it) => {
      if (ids.has(it.id)) throw new SamplingError(`Equipment item ${it.id} appears twice`);
      ids.add(it.id);
      if (it.stepId && !stepIds.has(it.stepId)) throw new SamplingError(`${it.id} names a step (${it.stepId}) that is not in the plan`);
      for (const id of it.pointIds ?? []) if (!pointIds.has(id)) throw new SamplingError(`${it.id} names a sample (${id}) that is not in the plan`);
      const what = it.what.trim();
      return clean({ id: it.id, what, stepId: it.stepId || undefined, pointIds: it.pointIds?.length ? [...it.pointIds] : undefined, inCommercialProcess: it.inCommercialProcess, qualified: it.qualified, removedAfter: it.removedAfter });
    });
    cleaned = clean({ used: value.used, items });
    if (cleaned.used === undefined && !items.length) cleaned = undefined;
  }
  if (JSON.stringify(cur ?? null) === JSON.stringify(cleaned ?? null)) return project;
  plan.designReview = { ...plan.designReview };
  if (cleaned) plan.designReview.studyEquipment = cleaned;
  else delete plan.designReview.studyEquipment;
  tidyReview(plan);
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}.designReview.studyEquipment`, detail: `Equipment used only for sampling in ${planId} edited`, before: { studyEquipment: cur ?? null }, after: { studyEquipment: cleaned ?? null } });
  return next;
}

/**
 * "Flag when sampling takes more than __ %" of a batch (check C1). A number above 0, or undefined for blank: with no number the finding only
 * shows the volumes once to confirm. No default percent exists. The change is logged like every other plan edit.
 */
export function setVolumeFlagPercent(project: Project, planId: string, percent: number | undefined, actor: Actor): Project {
  if (percent !== undefined && !(Number.isFinite(percent) && percent > 0)) throw new SamplingError("The percentage must be a number above 0, or left blank");
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const cur = plan.designReview?.volumeFlagPercent;
  if (cur === percent) return project;
  plan.designReview = { ...plan.designReview };
  if (percent === undefined) delete plan.designReview.volumeFlagPercent;
  else plan.designReview.volumeFlagPercent = percent;
  tidyReview(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_plan_update", path: `sampling.${planId}.designReview.volumeFlagPercent`, detail: `Volume flag of ${planId} ${percent === undefined ? "cleared (no threshold)" : `set to ${percent} %`}`, before: { volumeFlagPercent: cur ?? null }, after: { volumeFlagPercent: percent ?? null } });
  return next;
}

/** The next free equipment id (EQ-01 ...) given the items now listed. */
export function nextStudyEquipmentId(items: readonly { id: string }[]): string {
  const max = items.reduce((m, it) => Math.max(m, Number(/^EQ-(\d+)$/.exec(it.id)?.[1] ?? 0)), 0);
  return `EQ-${String(max + 1).padStart(2, "0")}`;
}

export function deletePlan(project: Project, planId: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  next.sampling.plans = next.sampling.plans.filter((p) => p.id !== planId);
  // The whole plan is kept in the log, so removing it never loses what it said.
  log(next, actor, { action: "sampling_plan_remove", path: `sampling.${planId}`, detail: `Sampling plan ${planId} removed: ${plan.title}`, before: plan });
  return next;
}

