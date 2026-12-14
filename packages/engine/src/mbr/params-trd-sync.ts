/** Parameter rows and the TRD change notices (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { MBR_CHOICE_LABEL, type Actor, type MbrChoice, type MbrParamRow, type MbrRecord, type MbrTrdRef, type Project } from "@gap/process-model";
import { resolveTrdValue, trdValueDiffers } from "./mbr-values";
import { MbrError, text, clean, blockLoc, rowPath, trdOf } from "./core";
import { mutate } from "./mutate";
import { trdRowFor } from "./blocks";

// ------------------------------------------------------------------ parameter rows

export interface TrdRowRef {
  collection: MbrTrdRef["collection"];
  itemKey: string;
  field: string;
}

export function addParamRow(project: Project, recordId: string, blockId: string, input: { label: string; ref?: TrdRowRef }, actor: Actor): { project: Project; rowId: string } {
  let rowId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    const label = text(input.label);
    if (!label) throw new MbrError("The row needs a label");
    rowId = ids("R");
    const trd = input.ref ? trdRowFor({ unitOp: section.unitOp, trd: trdOf(project, rec), at: actor.at }, input.ref.collection, input.ref.itemKey, input.ref.field) : undefined;
    block.params.push(clean({ id: rowId, label, trd }));
    return { action: "mbr_row_add", path: rowPath(rec, section, block, rowId), detail: `Parameter row "${label}" added to block "${block.title}" in ${rec.id}`, after: clean({ label, trdValue: trd ? (trd.text ? [trd.text, trd.unit].filter(Boolean).join(" ") : "value not held by the site") : undefined }) };
  });
  return { project: out, rowId };
}

export interface ParamPatch {
  label?: string;
  mbrValue?: string | null;
  mbrUnit?: string | null;
  /** null clears the choice (the row reads "not decided" again). */
  choice?: MbrChoice | null;
  reason?: string | null;
  studyPoint?: boolean;
}

const choiceWords = (c: MbrChoice | undefined) => (c ? MBR_CHOICE_LABEL[c] : "Not decided");

function paramSnapshot(r: MbrParamRow) {
  return { label: r.label, mbrValue: r.mbrValue, mbrUnit: r.mbrUnit, choice: choiceWords(r.choice), reason: r.reason, studyPoint: r.studyPoint ? "Yes" : "No" };
}

function paramLoc(rec: MbrRecord, rowId: string) {
  for (const section of rec.sections) for (const block of section.blocks) {
    const row = block.params.find((p) => p.id === rowId);
    if (row) return { section, block, row };
  }
  throw new MbrError(`Row ${rowId} is not in ${rec.id}`);
}

export function setParam(project: Project, recordId: string, rowId: string, patch: ParamPatch, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, row } = paramLoc(rec, rowId);
    const before = paramSnapshot(row);
    if (patch.label !== undefined) {
      const l = text(patch.label);
      if (!l) throw new MbrError("The row needs a label");
      row.label = l;
    }
    if (patch.choice !== undefined) {
      if (patch.choice === null) delete row.choice;
      else row.choice = patch.choice;
      if (patch.choice === "same_as_trd") {
        // "Same as TRD" makes the MBR value the TRD value (the unit too, copied as the TRD states it). A TRD that holds no value leaves
        // the MBR value blank: the row then reads "value not held by the site", never a made-up number.
        if (patch.mbrValue !== undefined || patch.mbrUnit !== undefined) throw new MbrError("While the choice is 'same as TRD' the batch record value follows the TRD value. Choose 'tightened by the CMO' to enter a different value.");
        const t = row.trd && row.trd.status === "established" ? row.trd : undefined;
        if (t?.text) row.mbrValue = t.text;
        else delete row.mbrValue;
        if (t?.unit) row.mbrUnit = t.unit;
        else delete row.mbrUnit;
      }
    }
    if (patch.mbrValue !== undefined || patch.mbrUnit !== undefined) {
      if (row.choice === "same_as_trd") throw new MbrError("While the choice is 'same as TRD' the batch record value follows the TRD value. Choose 'tightened by the CMO' to enter a different value.");
      if (patch.mbrValue !== undefined) {
        const v = text(patch.mbrValue);
        if (v) row.mbrValue = v;
        else delete row.mbrValue;
      }
      if (patch.mbrUnit !== undefined) {
        const u = text(patch.mbrUnit);
        if (u) row.mbrUnit = u;
        else delete row.mbrUnit;
      }
    }
    if (patch.reason !== undefined) {
      const r = text(patch.reason);
      if (r) row.reason = r;
      else delete row.reason;
    }
    if (patch.studyPoint !== undefined) {
      if (patch.studyPoint) row.studyPoint = true;
      else delete row.studyPoint;
    }
    const after = paramSnapshot(row);
    if (JSON.stringify(before) === JSON.stringify(after)) return undefined;
    return { action: "mbr_row_update", path: rowPath(rec, section, block, rowId), detail: `Parameter row "${row.label}" edited in block "${block.title}" in ${rec.id}`, before, after };
  });
}

export function removeParamRow(project: Project, recordId: string, rowId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, row } = paramLoc(rec, rowId);
    block.params = block.params.filter((p) => p.id !== rowId);
    return { action: "mbr_row_remove", path: rowPath(rec, section, block, rowId), detail: `Parameter row "${row.label}" removed from block "${block.title}" in ${rec.id}`, before: paramSnapshot(row) };
  });
}

// ------------------------------------------------------------------ TRD changes

/** The TRD value as the TRD says it now, for a row's reference. Undefined when the TRD record is gone. */
export function liveTrdValue(project: Project, rec: MbrRecord, ref: MbrTrdRef, at = ref.copiedAt): MbrTrdRef | undefined {
  const doc = project.trd.documents.find((d) => d.id === ref.trdId);
  const unitOp = ref.path.split(".")[1];
  if (!doc || !unitOp) return undefined;
  void rec;
  return resolveTrdValue(doc, unitOp, ref.collection, ref.itemKey, ref.field, at);
}

export interface TrdNotice {
  blockId: string;
  rowId: string;
  kind: "param" | "time_limit";
  label: string;
  /** The TRD record the value was copied from is gone: there is nothing to update from. */
  trdGone: boolean;
}

/** Rows whose TRD value changed since it was copied ("TRD value changed since this was set"). */
export function trdNotices(project: Project, rec: MbrRecord): TrdNotice[] {
  const out: TrdNotice[] = [];
  const check = (blockId: string, rowId: string, kind: TrdNotice["kind"], label: string, ref: MbrTrdRef | undefined) => {
    if (!ref) return;
    const live = liveTrdValue(project, rec, ref);
    if (!live) out.push({ blockId, rowId, kind, label, trdGone: true });
    else if (trdValueDiffers(ref, live)) out.push({ blockId, rowId, kind, label, trdGone: false });
  };
  for (const s of rec.sections) for (const b of s.blocks) {
    b.params.forEach((p) => check(b.id, p.id, "param", p.label, p.trd));
    b.timeLimits.forEach((t) => check(b.id, t.id, "time_limit", t.label, t.trd));
  }
  return out;
}

/**
 * Brings one row up to the TRD value as it is now. The copy of the TRD value is replaced; where the row says "same as TRD" the MBR
 * value follows it; where the author tightened the value, the MBR value is left alone. A time limit's critical limit is the TRD value,
 * so it follows. Only this click does it: a changed TRD never rewrites the batch record by itself.
 */
export function updateRowFromTrd(project: Project, recordId: string, rowId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    for (const section of rec.sections) for (const block of section.blocks) {
      const row = block.params.find((p) => p.id === rowId);
      const limit = block.timeLimits.find((t) => t.id === rowId);
      const target = row ?? limit;
      if (!target) continue;
      if (!target.trd) throw new MbrError("This row has no TRD value to update from");
      const live = liveTrdValue(project, rec, target.trd, actor.at);
      if (!live) throw new MbrError("The TRD record is no longer in the project");
      if (!trdValueDiffers(target.trd, live)) return undefined;
      const beforeText = [target.trd.text, target.trd.unit].filter(Boolean).join(" ") || "value not held by the site";
      const afterText = [live.text, live.unit].filter(Boolean).join(" ") || "value not held by the site";
      target.trd = live;
      if (row && row.choice === "same_as_trd") {
        if (live.status === "established" && live.text) row.mbrValue = live.text;
        else delete row.mbrValue;
        if (live.status === "established" && live.unit) row.mbrUnit = live.unit;
        else delete row.mbrUnit;
      }
      if (limit) {
        if (live.status === "established" && live.text) limit.value = live.text;
        else delete limit.value;
        if (live.status === "established" && live.unit) limit.unit = live.unit;
        else delete limit.unit;
      }
      return { action: "mbr_trd_refresh", path: rowPath(rec, section, block, rowId), detail: `TRD value brought up to date for "${target.label}" in block "${block.title}" in ${rec.id}`, before: { trdValue: beforeText }, after: { trdValue: afterText } };
    }
    throw new MbrError(`Row ${rowId} is not in ${rec.id}`);
  });
}

