/** Step numbering, cross-references and step edits (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrRecord, type Project } from "@gap/process-model";
import { MbrError, text, blockLoc, rowPath } from "./core";
import { mutate } from "./mutate";

// ------------------------------------------------------------------ numbering and cross-references

const REF = /\[\[step:(ST-\d+)\]\]/g;

/** Step numbers of a record ("9.14": section 9, fourteenth step of that section). Computed from the order, never stored. */
export function numberSteps(rec: MbrRecord): Map<string, string> {
  const out = new Map<string, string>();
  rec.sections.forEach((s, si) => {
    let n = 0;
    for (const b of s.blocks) for (const st of b.steps) out.set(st.id, `${si + 1}.${++n}`);
  });
  return out;
}

/** The number of a section (1-based position). */
export const sectionNumber = (rec: MbrRecord, sectionId: string): number => rec.sections.findIndex((s) => s.id === sectionId) + 1;

export const REMOVED_STEP = "(Step reference removed)";

/** Step text with its cross-references written as "(Step 9.14)". A reference to a step that is gone reads "(Step reference removed)". */
export function renderStepText(t: string, numbers: ReadonlyMap<string, string>): string {
  return t.replace(REF, (_m, id: string) => (numbers.has(id) ? `(Step ${numbers.get(id)})` : REMOVED_STEP));
}

/** Ids of the steps a text refers to. */
export const stepRefsIn = (t: string): string[] => [...t.matchAll(REF)].map((m) => m[1]!);

export const stepRefToken = (stepId: string) => `[[step:${stepId}]]`;

/** The number of a step as text, or a note that the step is gone (for step ranges of time-limit targets). */
export const stepNumberText = (numbers: ReadonlyMap<string, string>, id: string | undefined): string => (id ? (numbers.get(id) ? `Step ${numbers.get(id)}` : "step removed") : "");

/** References whose target step no longer exists (information for the open-items panel). */
export function brokenReferences(rec: MbrRecord): { sectionId: string; blockId: string; stepId: string; text: string }[] {
  const all = new Set(rec.sections.flatMap((s) => s.blocks.flatMap((b) => b.steps.map((x) => x.id))));
  const out: { sectionId: string; blockId: string; stepId: string; text: string }[] = [];
  for (const s of rec.sections) for (const b of s.blocks) for (const st of b.steps) if (stepRefsIn(st.text).some((id) => !all.has(id))) out.push({ sectionId: s.id, blockId: b.id, stepId: st.id, text: st.text });
  return out;
}


// ------------------------------------------------------------------ steps

function stepLoc(rec: MbrRecord, stepId: string) {
  for (const section of rec.sections) for (const block of section.blocks) {
    const index = block.steps.findIndex((s) => s.id === stepId);
    if (index >= 0) return { section, block, index };
  }
  throw new MbrError(`Step ${stepId} is not in ${rec.id}`);
}

export function addMbrStep(project: Project, recordId: string, blockId: string, stepText: string, actor: Actor, index?: number): { project: Project; stepId: string } {
  let stepId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    stepId = ids("ST");
    const at = index === undefined ? block.steps.length : Math.max(0, Math.min(index, block.steps.length));
    block.steps.splice(at, 0, { id: stepId, text: stepText });
    return { action: "mbr_step_add", path: rowPath(rec, section, block, stepId), detail: `Step added to block "${block.title}" in ${rec.id}`, after: { text: stepText } };
  });
  return { project: out, stepId };
}

export function updateMbrStep(project: Project, recordId: string, stepId: string, stepText: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = stepLoc(rec, stepId);
    const step = block.steps[index]!;
    if (step.text === stepText) return undefined;
    const before = step.text;
    step.text = stepText;
    return { action: "mbr_step_update", path: rowPath(rec, section, block, stepId), detail: `Step text edited in block "${block.title}" in ${rec.id}`, before: { text: before }, after: { text: stepText } };
  });
}

export function moveMbrStep(project: Project, recordId: string, stepId: string, delta: -1 | 1, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = stepLoc(rec, stepId);
    const j = index + delta;
    if (j < 0 || j >= block.steps.length) return undefined;
    const [s] = block.steps.splice(index, 1);
    block.steps.splice(j, 0, s!);
    return { action: "mbr_step_move", path: rowPath(rec, section, block, stepId), detail: `Step moved ${delta < 0 ? "up" : "down"} in block "${block.title}" in ${rec.id}` };
  });
}

export function removeMbrStep(project: Project, recordId: string, stepId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = stepLoc(rec, stepId);
    const [s] = block.steps.splice(index, 1);
    return { action: "mbr_step_remove", path: rowPath(rec, section, block, stepId), detail: `Step removed from block "${block.title}" in ${rec.id}`, before: { text: s!.text } };
  });
}

