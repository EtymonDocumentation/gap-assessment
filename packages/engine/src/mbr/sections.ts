/** Section edits (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type Project } from "@gap/process-model";
import { MbrError, text, clean, sectionOf } from "./core";
import { mutate } from "./mutate";

// ------------------------------------------------------------------ sections

export function addSection(project: Project, recordId: string, input: { unitOp?: string; title: string }, actor: Actor, index?: number): { project: Project; sectionId: string } {
  let sectionId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const title = text(input.title);
    if (!title) throw new MbrError("The section needs a title");
    sectionId = ids("SC");
    const at = index === undefined ? rec.sections.length : Math.max(0, Math.min(index, rec.sections.length));
    rec.sections.splice(at, 0, clean({ id: sectionId, unitOp: input.unitOp, title, blocks: [] }));
    return { action: "mbr_section_add", path: `mbr.${rec.id}.${sectionId}`, detail: `Section "${title}" added to ${rec.id}`, after: { title } };
  });
  return { project: out, sectionId };
}

export function updateSection(project: Project, recordId: string, sectionId: string, patch: { title?: string }, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const s = sectionOf(rec, sectionId);
    const title = text(patch.title);
    if (!title || title === s.title) return undefined;
    const before = s.title;
    s.title = title;
    return { action: "mbr_section_update", path: `mbr.${rec.id}.${s.id}`, detail: `Section renamed in ${rec.id}`, before: { title: before }, after: { title } };
  });
}

export function moveSection(project: Project, recordId: string, sectionId: string, delta: -1 | 1, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const i = rec.sections.findIndex((s) => s.id === sectionId);
    if (i < 0) throw new MbrError(`Section ${sectionId} is not in ${rec.id}`);
    const j = i + delta;
    if (j < 0 || j >= rec.sections.length) return undefined;
    const [s] = rec.sections.splice(i, 1);
    rec.sections.splice(j, 0, s!);
    return { action: "mbr_section_move", path: `mbr.${rec.id}.${s!.id}`, detail: `Section "${s!.title}" moved ${delta < 0 ? "up" : "down"} in ${rec.id}` };
  });
}

export function removeSection(project: Project, recordId: string, sectionId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const s = sectionOf(rec, sectionId);
    rec.sections = rec.sections.filter((x) => x.id !== sectionId);
    return { action: "mbr_section_remove", path: `mbr.${rec.id}.${s.id}`, detail: `Section "${s.title}" removed from ${rec.id} (with ${s.blocks.length} blocks)`, before: { title: s.title, blocks: s.blocks } };
  });
}

