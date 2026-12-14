/** Flow-figure data and prefill suggestions (part of sampling.ts, split by topic; sampling.ts re-exports the public names). */
import { type Actor, type PlanHold, type PlanSubProcess, type PlanTimeTarget, type PlanTimeZero, type Project, type SamplingPlan } from "@gap/process-model";
import { SamplingError, nextId, log, planOf, assertValid } from "./core";

// ------------------------------------------------------------------ flow-figure data (plan format 1.4.0)

/*
 * Holds, time targets, sub-processes and time zero are OPTIONAL plan data for the PPQ flow figures. Nothing here is required,
 * defaulted or checked for completeness; the only rule is reference integrity (an id must exist), which the schema keeps. Every edit
 * goes through the same clone / validate / change-log path as the rest of the plan, with the old value kept.
 */

/** The figure data of a plan as one object, for the "before" of a change-log event. */
export function figureDataOf(plan: SamplingPlan) {
  return structuredClone({ holds: plan.holds ?? [], timeTargets: plan.timeTargets ?? [], subProcesses: plan.subProcesses ?? [], timeZero: plan.timeZero ?? null });
}

/**
 * Removes the figure data that depended on steps that are gone, and says what was removed (the sentence goes into the change log).
 * A hold after a removed step goes with it, and samples that sat on that hold stay on their step but lose the hold; a time target
 * that starts or ends on a removed step cannot be drawn and goes; a sub-process that fed a removed step is kept but no longer feeds
 * anything (its steps and its own target are still the person's work); time zero on a removed step goes back to "not chosen".
 */
export function pruneFigureData(plan: SamplingPlan, goneSteps: ReadonlySet<string>, at: string): string[] {
  const out: string[] = [];
  if (!goneSteps.size) return out;
  const goneHolds = new Set((plan.holds ?? []).filter((h) => goneSteps.has(h.afterStepId)).map((h) => h.id));
  if (goneHolds.size) {
    out.push(`hold ${[...goneHolds].join(", ")}`);
    plan.holds = (plan.holds ?? []).filter((h) => !goneHolds.has(h.id));
    if (!plan.holds.length) delete plan.holds;
    for (const p of plan.points) {
      if (p.flow?.holdId && goneHolds.has(p.flow.holdId)) {
        delete p.flow.holdId;
        p.updatedAt = at;
      }
    }
  }
  const goneTargets = (plan.timeTargets ?? []).filter((t) => goneSteps.has(t.fromStepId) || goneSteps.has(t.toStepId));
  if (goneTargets.length) {
    out.push(`time target ${goneTargets.map((t) => t.id).join(", ")}`);
    plan.timeTargets = (plan.timeTargets ?? []).filter((t) => !goneTargets.includes(t));
    if (!plan.timeTargets.length) delete plan.timeTargets;
  }
  for (const b of plan.subProcesses ?? []) {
    if (b.feedsStepId && goneSteps.has(b.feedsStepId)) {
      delete b.feedsStepId;
      out.push(`${b.id} no longer feeds a step`);
    }
  }
  if (plan.timeZero && goneSteps.has(plan.timeZero.stepId)) {
    delete plan.timeZero;
    out.push("time zero");
  }
  return out;
}

type FigureList = "holds" | "timeTargets" | "subProcesses";
const FIGURE_KIND: Record<FigureList, { prefix: "HD" | "TT" | "SB"; noun: string }> = {
  holds: { prefix: "HD", noun: "hold" },
  timeTargets: { prefix: "TT", noun: "time target" },
  subProcesses: { prefix: "SB", noun: "sub-process" },
};

type Item<K extends FigureList> = K extends "holds" ? PlanHold : K extends "timeTargets" ? PlanTimeTarget : PlanSubProcess;

/** Trims the free text of a figure item and drops empty optional text, so "cleared" really is absent. */
function tidy<K extends FigureList>(kind: K, item: Item<K>): Item<K> {
  const o = { ...item } as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (typeof v === "string") {
      const t = v.trim();
      if (t) o[k] = t;
      else delete o[k];
    } else if (v === undefined || v === null) delete o[k];
  }
  if (!o.label) throw new SamplingError(`The ${FIGURE_KIND[kind].noun} needs a name`);
  for (const k of ["durationHours", "hours"]) if (k in o && !(typeof o[k] === "number" && Number.isFinite(o[k]) && (o[k] as number) >= 0)) throw new SamplingError("Hours are a number, zero or more");
  return o as unknown as Item<K>;
}

export function addFigureItem<K extends FigureList>(project: Project, planId: string, kind: K, input: Omit<Item<K>, "id">, actor: Actor): { project: Project; itemId: string } {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const list = (plan[kind] ??= []) as Item<K>[];
  const { prefix, noun } = FIGURE_KIND[kind];
  const id = nextId(next, prefix, plan.id, list.map((x) => x.id));
  const item = tidy(kind, { ...input, id } as Item<K>);
  list.push(item);
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: `sampling_${noun.replace(/\W/g, "_")}_add`, path: `sampling.${planId}.${id}`, detail: `${noun[0]!.toUpperCase()}${noun.slice(1)} ${id} added to ${planId}: ${item.label}`, after: structuredClone(item) });
  return { project: next, itemId: id };
}

export function updateFigureItem<K extends FigureList>(project: Project, planId: string, kind: K, itemId: string, patch: Partial<Omit<Item<K>, "id">>, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const list = (plan[kind] ?? []) as Item<K>[];
  const i = list.findIndex((x) => x.id === itemId);
  const { noun } = FIGURE_KIND[kind];
  if (i < 0) throw new SamplingError(`${noun[0]!.toUpperCase()}${noun.slice(1)} ${itemId} is not in plan ${planId}`);
  const before = structuredClone(list[i]!);
  const merged = { ...before, ...patch } as Item<K>;
  list[i] = tidy(kind, merged);
  if (JSON.stringify(before) === JSON.stringify(list[i])) return project;
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: `sampling_${noun.replace(/\W/g, "_")}_update`, path: `sampling.${planId}.${itemId}`, detail: `${noun[0]!.toUpperCase()}${noun.slice(1)} ${itemId} of ${planId} edited`, before, after: structuredClone(list[i]) });
  return next;
}

export function removeFigureItem(project: Project, planId: string, kind: FigureList, itemId: string, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const list = (plan[kind] ?? []) as { id: string }[];
  const before = list.find((x) => x.id === itemId);
  const { noun } = FIGURE_KIND[kind];
  if (!before) throw new SamplingError(`${noun[0]!.toUpperCase()}${noun.slice(1)} ${itemId} is not in plan ${planId}`);
  const freed: string[] = [];
  if (kind === "holds") {
    // Samples that sat on the hold stay on their step; only the hold position goes.
    for (const p of plan.points) {
      if (p.flow?.holdId === itemId) {
        delete p.flow.holdId;
        p.updatedAt = actor.at;
        freed.push(p.id);
      }
    }
  }
  if (kind === "subProcesses") {
    for (const s of plan.steps) {
      if (s.subProcess === itemId) {
        delete s.subProcess;
        freed.push(s.id);
      }
    }
  }
  const rest = list.filter((x) => x.id !== itemId);
  if (rest.length) (plan[kind] as unknown) = rest;
  else delete plan[kind];
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, {
    action: `sampling_${noun.replace(/\W/g, "_")}_remove`,
    path: `sampling.${planId}.${itemId}`,
    detail: `${noun[0]!.toUpperCase()}${noun.slice(1)} ${itemId} removed from ${planId}${freed.length ? ` (${freed.join(", ")} kept, no longer linked to it)` : ""}`,
    before: structuredClone(before),
  });
  return next;
}

/** Chooses (or with null clears) time zero of the time-scale figure. Without it the figure starts at the end of the first main step. */
export function setTimeZero(project: Project, planId: string, timeZero: PlanTimeZero | null, actor: Actor): Project {
  const next = structuredClone(project);
  const plan = planOf(next, planId);
  const before = plan.timeZero ? structuredClone(plan.timeZero) : null;
  if (timeZero) plan.timeZero = { stepId: timeZero.stepId, edge: timeZero.edge };
  else delete plan.timeZero;
  if (JSON.stringify(before) === JSON.stringify(plan.timeZero ?? null)) return project;
  assertValid(plan);
  plan.updatedAt = actor.at;
  log(next, actor, { action: "sampling_time_zero_update", path: `sampling.${planId}`, detail: `Time zero of the flow figure in ${planId} ${timeZero ? "set" : "cleared"}`, before: { timeZero: before }, after: { timeZero: plan.timeZero ?? null } });
  return next;
}

// ------------------------------------------------------------------ prefill suggestions for the figure

export interface HoldSuggestion {
  afterStepId: string;
  label: string;
  durationText: string;
  durationHours?: number;
  condition?: string;
  /** The hold-time point the values come from. */
  fromPoint: string;
}

const HOURS_PER: Record<string, number> = { minutes: 1 / 60, hours: 1, days: 24 };

/**
 * Holds the plan's own hold-time points describe (type "hold time", the step after which material is held, the durations being
 * studied, the condition) that are not yet holds of the figure. A SUGGESTION only: the caller shows it and the person accepts or edits
 * it; the figure reads the plan's `holds`, never these. The longest studied duration is offered as the hours because a hold-time
 * study is run up to the proposed maximum; the text keeps every studied duration so nothing is hidden.
 */
export function holdSuggestions(plan: SamplingPlan): HoldSuggestion[] {
  const out: HoldSuggestion[] = [];
  for (const p of plan.points) {
    const h = p.detail?.hold;
    if (p.type !== "hold_time" || !h?.holdStep) continue;
    const step = plan.steps.find((s) => s.unitOp === h.holdStep);
    if (!step) continue;
    if ((plan.holds ?? []).some((x) => x.afterStepId === step.id) || out.some((x) => x.afterStepId === step.id)) continue;
    const durations = h.durations ?? [];
    const hours = durations.length ? Math.max(...durations.map((d) => d.value * (HOURS_PER[d.unit] ?? 1))) : undefined;
    out.push({
      afterStepId: step.id,
      label: `Hold after ${step.label}`,
      durationText: durations.map((d) => `${d.value} ${d.unit === "minutes" ? "min" : d.unit === "hours" ? "h" : "days"}`).join(" / "),
      ...(hours !== undefined ? { durationHours: Math.round(hours * 100) / 100 } : {}),
      ...(h.condition?.trim() ? { condition: h.condition.trim() } : {}),
      fromPoint: p.id,
    });
  }
  return out;
}

/** The text of a step box ("S2") the project or the TRD can supply, one line per parameter. Keyed by plan step id. */
export type FigureTextSuggestions = Record<string, string[]>;
