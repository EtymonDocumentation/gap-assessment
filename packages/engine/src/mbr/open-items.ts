/** TRD requirements without a step, and the open items (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrLibraryBlock, type MbrRecord, type MbrTrdRef, type Project, type TrdDocument, type TrdItem } from "@gap/process-model";
import { effectiveField } from "../trd/trd";
import { trdOpenItemsFor, type TrdTemplateFor } from "../trd/trd-document";
import { text, recOf, trdOf } from "./core";
import { holdEntryInfo } from "./split-state";
import { brokenReferences } from "./steps";
import { unplacedSamples, planPointsNotInRecord } from "./samples-plan-sync";
import { addBlockFromLibrary, addCustomBlock } from "./blocks";
import { addSection } from "./sections";
import { addParamRow } from "./params-trd-sync";

// ------------------------------------------------------------------ open items and TRD requirements

export interface TrdRequirement {
  stepId: string;
  unitOp: string;
  stepLabel: string;
  collection: TrdItem["collection"] & MbrTrdRef["collection"];
  itemKey: string;
  label: string;
  /** The field a new row would pull (set point, PAR, NOR or the first field that holds a value). */
  field: string;
  /** Library blocks that pull this item. */
  suggestedBlockIds: string[];
}

/** The field of a TRD item that carries its value, in the order a batch record needs it: set point, then PAR, then NOR, then a field. */
export function requirementField(item: TrdItem): string | undefined {
  const lim = item.limits;
  if (lim?.setPoint) return "setPoint";
  const established = (key: string) => {
    const f = item.fields.find((x) => x.key === key);
    return f ? effectiveField(f).status === "established" : false;
  };
  if (established("setPoint")) return "setPoint";
  if (lim?.par) return "par";
  if (lim?.nor) return "nor";
  const other = item.fields.find((f) => f.key !== "classification" && effectiveField(f).status === "established");
  return other?.key;
}

/** TRD parameters and in-process controls with a value that no row of the record carries ("TRD requirement without an MBR step"). */
export function trdRequirementsWithoutStep(rec: MbrRecord, trd: TrdDocument | undefined, library: readonly MbrLibraryBlock[] = []): TrdRequirement[] {
  if (!trd) return [];
  const covered = new Set<string>();
  const cover = (ref: MbrTrdRef | undefined) => {
    if (ref) covered.add(ref.path.split(".").slice(0, 4).join("."));
  };
  for (const s of rec.sections) for (const b of s.blocks) {
    b.params.forEach((p) => cover(p.trd));
    b.timeLimits.forEach((t) => cover(t.trd));
  }
  const out: TrdRequirement[] = [];
  for (const step of trd.steps) {
    if (!step.key) continue;
    for (const item of step.items) {
      if (item.collection !== "param" && item.collection !== "ipc") continue;
      const field = requirementField(item);
      if (!field) continue;
      if (covered.has(`uo.${step.key}.${item.collection}.${item.key}`)) continue;
      out.push({
        stepId: step.id,
        unitOp: step.key,
        stepLabel: step.label,
        collection: item.collection,
        itemKey: item.key,
        label: item.label,
        field,
        suggestedBlockIds: library.filter((b) => (b.unitOps.length === 0 || b.unitOps.includes(step.key!)) && [...b.params, ...b.timeLimits].some((p) => p.collection === item.collection && p.itemKey === item.key)).map((b) => b.id),
      });
    }
  }
  return out;
}

/**
 * Adds a block for a TRD requirement that has no step yet. With a library block, that block is placed (its rows pull the item); without
 * one, a block of the author's is made with a row for the item. The section for the unit operation is created when the record has none.
 */
export function addBlockForRequirement(
  project: Project,
  recordId: string,
  req: TrdRequirement,
  library: MbrLibraryBlock | undefined,
  actor: Actor,
  sectionIndex?: number,
  sectionTitle?: string,
): { project: Project; blockId: string } {
  let p = project;
  const rec = recOf(p, recordId);
  let section = rec.sections.find((s) => s.unitOp === req.unitOp);
  if (!section) {
    const r = addSection(p, recordId, { unitOp: req.unitOp, title: sectionTitle ?? req.stepLabel }, actor, sectionIndex);
    p = r.project;
    section = recOf(p, recordId).sections.find((s) => s.id === r.sectionId)!;
  }
  if (library) return addBlockFromLibrary(p, recordId, section.id, library, actor);
  const b = addCustomBlock(p, recordId, section.id, { title: req.label }, actor);
  const row = addParamRow(b.project, recordId, b.blockId, { label: req.label, ref: { collection: req.collection, itemKey: req.itemKey, field: req.field } }, actor);
  return { project: row.project, blockId: b.blockId };
}

export interface MbrOpenItem {
  kind: "not_decided" | "no_step" | "broken_reference" | "no_trd_value" | "sample_not_placed" | "sample_not_in_record" | "no_purpose" | "no_sections" | "trd_open" | "before_issue" | "hold_end_unset";
  where: string;
  text: string;
  blockId?: string;
  rowId?: string;
  /** sample_not_in_record: the plan point the record has no row for, and the sections that could take it (one section: "Add to <section>"). */
  pointId?: string;
  sectionIds?: string[];
  /** sample_not_in_record: the plan names no unit operation for the point, so any section could take it. */
  chooseWhere?: boolean;
}

const BEFORE_ISSUE = /(entered|completed|filled in)[^.]*before (the record is |the batch record is )?issu(e|ed)/i;

/**
 * Everything the record still leaves open, in document order. Information only. `trdTemplate` finds the template a TRD follows (see trdOpenItemsFor), so
 * the count of the TRD's open items here is the one the TRD itself shows.
 */
export function mbrOpenItems(project: Project, rec: MbrRecord, library: readonly MbrLibraryBlock[] = [], trdTemplate?: TrdTemplateFor): MbrOpenItem[] {
  const out: MbrOpenItem[] = [];
  // A record with no purpose or no steps is not "complete"; counting zero open items for it would read as "nothing left to do". An unknown
  // must stay visible, so the gaps that make a record empty are open items too.
  if (!rec.purpose?.trim()) out.push({ kind: "no_purpose", where: "Batch record", text: "No purpose entered" });
  if (!rec.sections.length) out.push({ kind: "no_sections", where: "Batch record", text: "No steps yet" });
  // A split record that does not say where the hold ends: nothing is chosen for the author, the entry stays at the top of Part 2 meanwhile.
  if (rec.split && !holdEntryInfo(project, rec).holdEndStepId) out.push({ kind: "hold_end_unset", where: "Split of the record", text: "Say at which step the hold ends" });
  // The record takes values from its TRD. While the TRD has open items, those values may still change, so the record says so (one line).
  const trd = trdOf(project, rec);
  const trdOpen = trd ? trdOpenItemsFor(project, trd, trdTemplate?.(trd)).length : 0;
  if (trd && trdOpen) out.push({ kind: "trd_open", where: `${trd.id}`, text: `The TRD still has ${trdOpen} open item${trdOpen === 1 ? "" : "s"}` });
  for (const s of rec.sections) for (const b of s.blocks) {
    // A step that says its value is "entered before issue" is a placeholder: the value is missing until someone enters it.
    for (const st of b.steps) if (BEFORE_ISSUE.test(st.text)) out.push({ kind: "before_issue", where: `${s.title}, ${b.title}`, text: "To be entered before issue", blockId: b.id });
    for (const r of b.params) {
      const where = `${s.title}, ${b.title}, ${r.label}`;
      if (r.studyPoint) continue;
      if (!r.choice || r.choice === "not_decided") out.push({ kind: "not_decided", where, text: "Not decided", blockId: b.id, rowId: r.id });
      else if (r.choice === "same_as_trd" && !r.mbrValue) out.push({ kind: "no_trd_value", where, text: "Same as TRD, but the TRD value is not held by the site", blockId: b.id, rowId: r.id });
    }
  }
  const onEntries = new Set(holdEntryInfo(project, rec).entries.flatMap((e) => e.samples.map((x) => x.pointId)));
  for (const s of rec.sections) for (const x of unplacedSamples(s, onEntries)) out.push({ kind: "sample_not_placed", where: `${s.title}, sample ${x.pointId}`, text: `No step names this sample (${x.test}): add the step where it is taken`, blockId: x.blockId, rowId: x.rowId });
  // The sampling plan asks for these samples and the record has no row for them. Counted as open items so that "nothing open" never hides a
  // sample of the plan; the Word and HTML open-items table prints the same two columns.
  for (const x of planPointsNotInRecord(project, rec)) {
    const titles = x.sectionIds.map((id) => rec.sections.find((s) => s.id === id)!.title);
    out.push({
      kind: "sample_not_in_record",
      where: x.chooseWhere ? "Choose where" : titles.length === 1 ? titles[0]! : `Choose where: ${titles.join(", ")}`,
      text: `In the sampling plan, not in this batch record: ${x.pointId} (${x.test})`,
      pointId: x.pointId,
      sectionIds: x.sectionIds,
      chooseWhere: x.chooseWhere,
    });
  }
  for (const q of trdRequirementsWithoutStep(rec, trdOf(project, rec), library)) out.push({ kind: "no_step", where: `${q.stepLabel}, ${q.label}`, text: "TRD requirement without a batch record step" });
  for (const x of brokenReferences(rec)) {
    const s = rec.sections.find((sec) => sec.id === x.sectionId)!;
    out.push({ kind: "broken_reference", where: s.title, text: "A step reference points to a step that was removed", blockId: x.blockId });
  }
  return out;
}
