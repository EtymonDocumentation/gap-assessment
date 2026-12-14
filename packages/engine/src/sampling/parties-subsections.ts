/** Plan parties, agency requests and custom subsections (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { type Actor, type AgencyRequest, type CustomSubsection, type PlanParty, type Project, type SamplingPlan, type SubsectionBlock } from "@gap/process-model";
import { cleanText, isPlacement } from "@gap/sampling";
import { SamplingError, type AgencyRequestInput, type AgencyRequestPatch, type SubsectionInput, type SubsectionPatch, nextId, log, planOf, assertValid, clean } from "./core";

// ------------------------------------------------------------------ plan parties

/** Replaces the list of responsible parties named at plan level. The old list is kept in the change log. */
export function setParties(project: Project, planId: string, parties: PlanParty[], actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const cleaned = parties.map((p) => clean({ party: p.party, name: p.name.trim(), role: p.role?.trim() || undefined, department: p.department?.trim() || undefined, memoLine: p.memoLine }));
  if (cleaned.some((p) => !p.name)) throw new SamplingError("Every responsible party needs a name");
  if (JSON.stringify(cleaned) === JSON.stringify(plan.parties)) return project;
  const before = structuredClone(plan.parties);
  plan.parties = cleaned;
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_parties_update", path: `sampling.${planId}`, detail: `Responsible parties of ${planId} edited`, before, after: structuredClone(cleaned) });
  return next;
}

// ------------------------------------------------------------------ agency requests

const requestFields = (i: AgencyRequestPatch): AgencyRequestPatch => {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(i)) o[k] = typeof v === "string" ? v.trim() : v;
  return o as AgencyRequestPatch;
};

export function addAgencyRequest(project: Project, planId: string, input: AgencyRequestInput, actor: Actor): { project: Project; requestId: string } {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const id = nextId(next, "AR", planId, plan.agencyRequests.map((r) => r.id));
  const request = clean({ ...requestFields(input), id, sourceIds: input.sourceIds ?? [], createdAt: actor.at, updatedAt: actor.at } as AgencyRequest);
  plan.agencyRequests.push(request);
  // A register with a request in it cannot also say "there are none".
  const hadNone = plan.noAgencyRequests;
  delete plan.noAgencyRequests;
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_agency_add", path: `sampling.${planId}.${id}`, detail: `Agency request ${id} added to ${planId}`, ...(hadNone ? { before: { noAgencyRequests: true } } : {}), after: request });
  return { project: next, requestId: id };
}

export function updateAgencyRequest(project: Project, planId: string, requestId: string, patch: AgencyRequestPatch, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const i = plan.agencyRequests.findIndex((r) => r.id === requestId);
  if (i < 0) throw new SamplingError(`Agency request ${requestId} is not in plan ${planId}`);
  const before = plan.agencyRequests[i]!;
  const merged = clean({ ...structuredClone(before), ...structuredClone(requestFields(patch)) } as AgencyRequest);
  for (const k of Object.keys(patch) as (keyof AgencyRequestPatch)[]) if (patch[k] === undefined || patch[k] === "") delete (merged as unknown as Record<string, unknown>)[k];
  // The question and the agency are required text: clearing them is kept as an empty string, which is an open item.
  const mm = merged as { question?: string; agency?: string };
  if (!("question" in mm)) mm.question = "";
  if (!("agency" in mm)) mm.agency = "";
  plan.agencyRequests[i] = merged;
  assertValid(plan);
  const keep = (r: AgencyRequest) => JSON.stringify({ ...r, updatedAt: undefined });
  if (keep(before) === keep(merged)) return project;
  merged.updatedAt = actor.at;
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_agency_update", path: `sampling.${planId}.${requestId}`, detail: `Agency request ${requestId} of ${planId} edited`, before, after: structuredClone(merged) });
  return next;
}

export function removeAgencyRequest(project: Project, planId: string, requestId: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const request = plan.agencyRequests.find((r) => r.id === requestId);
  if (!request) throw new SamplingError(`Agency request ${requestId} is not in plan ${planId}`);
  const linked = plan.points.filter((p) => p.agencyRequestIds?.includes(requestId));
  if (linked.length) throw new SamplingError(`Point ${linked.map((p) => p.id).join(", ")} is linked to ${requestId}. Unlink it before removing the request.`);
  plan.agencyRequests = plan.agencyRequests.filter((r) => r.id !== requestId);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_agency_remove", path: `sampling.${planId}.${requestId}`, detail: `Agency request ${requestId} removed from ${planId}`, before: request });
  return next;
}

// ------------------------------------------------------------------ custom subsections

const cleanBlocks = (blocks: SubsectionBlock[]): SubsectionBlock[] =>
  blocks.map((b): SubsectionBlock => {
    switch (b.type) {
      case "paragraph":
        return { type: "paragraph", text: cleanText(b.text) };
      case "list":
        return { type: "list", items: b.items.map(cleanText) };
      case "table":
        return { type: "table", columns: b.columns.map(cleanText), rows: b.rows.map((r) => r.map(cleanText)) };
    }
  });

const nextOrder = (plan: SamplingPlan, placement: string, except?: string): number =>
  plan.subsections.filter((s) => s.placement === placement && s.id !== except).reduce((m, s) => Math.max(m, s.order + 1), 0);

export function addSubsection(project: Project, planId: string, input: SubsectionInput, actor: Actor): { project: Project; subsectionId: string } {
  if (!isPlacement(input.placement)) throw new SamplingError("Choose where the subsection goes");
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const id = nextId(next, "CS", planId, plan.subsections.map((s) => s.id));
  const sub: CustomSubsection = {
    id,
    title: cleanText(input.title).trim(),
    blocks: cleanBlocks(input.blocks),
    placement: input.placement,
    order: nextOrder(plan, input.placement),
    includeInCmo: input.includeInCmo ?? false,
    origin: input.origin ?? { kind: "manual" },
    createdAt: actor.at,
    updatedAt: actor.at,
  };
  plan.subsections.push(sub);
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, {
    action: "sampling_subsection_add",
    path: `sampling.${planId}.${id}`,
    detail: `Subsection ${id} added to ${planId}${sub.title ? `: ${sub.title}` : ""}${sub.origin.kind === "library" ? ` (from library item ${sub.origin.name} ${sub.origin.version})` : ""}`,
    after: sub,
  });
  return { project: next, subsectionId: id };
}

export function updateSubsection(project: Project, planId: string, subsectionId: string, patch: SubsectionPatch, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const sub = plan.subsections.find((s) => s.id === subsectionId);
  if (!sub) throw new SamplingError(`Subsection ${subsectionId} is not in plan ${planId}`);
  const before = structuredClone(sub);
  if (patch.title !== undefined) sub.title = cleanText(patch.title).trim();
  if (patch.blocks !== undefined) sub.blocks = cleanBlocks(patch.blocks);
  if (patch.includeInCmo !== undefined) sub.includeInCmo = patch.includeInCmo;
  if (patch.placement !== undefined && patch.placement !== sub.placement) {
    if (!isPlacement(patch.placement)) throw new SamplingError("Choose where the subsection goes");
    sub.placement = patch.placement;
    sub.order = nextOrder(plan, patch.placement, sub.id);
  }
  assertValid(plan);
  if (JSON.stringify({ ...before, updatedAt: 0 }) === JSON.stringify({ ...sub, updatedAt: 0 })) return project;
  sub.updatedAt = actor.at;
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_subsection_update", path: `sampling.${planId}.${subsectionId}`, detail: `Subsection ${subsectionId} of ${planId} edited`, before, after: structuredClone(sub) });
  return next;
}

/** Moves a subsection one place earlier or later among those with the same placement. */
export function moveSubsection(project: Project, planId: string, subsectionId: string, direction: "up" | "down", actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const sub = plan.subsections.find((s) => s.id === subsectionId);
  if (!sub) throw new SamplingError(`Subsection ${subsectionId} is not in plan ${planId}`);
  const siblings = plan.subsections.filter((s) => s.placement === sub.placement).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const i = siblings.findIndex((s) => s.id === subsectionId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= siblings.length) return project;
  const before = siblings.map((s) => s.id);
  [siblings[i], siblings[j]] = [siblings[j]!, siblings[i]!];
  siblings.forEach((s, n) => {
    s.order = n;
  });
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_subsection_move", path: `sampling.${planId}.${subsectionId}`, detail: `Subsection ${subsectionId} of ${planId} moved ${direction}`, before: { order: before }, after: { order: siblings.map((s) => s.id) } });
  return next;
}

export function removeSubsection(project: Project, planId: string, subsectionId: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const sub = plan.subsections.find((s) => s.id === subsectionId);
  if (!sub) throw new SamplingError(`Subsection ${subsectionId} is not in plan ${planId}`);
  plan.subsections = plan.subsections.filter((s) => s.id !== subsectionId);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_subsection_remove", path: `sampling.${planId}.${subsectionId}`, detail: `Subsection ${subsectionId} removed from ${planId}${sub.title ? `: ${sub.title}` : ""}`, before: sub });
  return next;
}

export function planById(project: Project, planId: string): SamplingPlan | undefined {
  return project.sampling.plans.find((p) => p.id === planId);
}


