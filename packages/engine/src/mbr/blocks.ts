/** Building blocks from the library and block edits (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrBlock, type MbrLibraryBlock, type MbrTrdRef, type Project, type SamplingPlan, type TrdDocument } from "@gap/process-model";
import { resolveTrdValue } from "./mbr-values";
import { blockVersion } from "./mbr-library";
import { MbrError, text, clean, log, type IdIssuer, sectionOf, blockLoc, rowPath, trdOf, planOf } from "./core";
import { mutate } from "./mutate";
import { candidateSamplePoints, sampleRow, placeSampleSteps } from "./samples-plan-sync";

// ------------------------------------------------------------------ building blocks from the library

export interface BlockContext {
  unitOp?: string;
  trd?: TrdDocument;
  plan?: SamplingPlan;
  at: string;
}

export function trdRowFor(ctx: BlockContext, collection: MbrTrdRef["collection"], itemKey: string, field: string): MbrTrdRef | undefined {
  if (!ctx.trd || !ctx.unitOp) return undefined;
  return resolveTrdValue(ctx.trd, ctx.unitOp, collection, itemKey, field, ctx.at);
}

/** A block instance from a library block: its own copy of the text, rows for the parameters it pulls, sample rows from the plan. */
export function instantiateBlock(lib: MbrLibraryBlock, ids: IdIssuer, ctx: BlockContext): MbrBlock {
  return clean({
    id: ids("BL"),
    libraryId: lib.id,
    libraryVersion: lib.version,
    title: lib.title,
    steps: lib.steps.map((t) => ({ id: ids("ST"), text: t })),
    params: lib.params.map((p) => clean({ id: ids("R"), key: p.key, label: p.label, trd: trdRowFor(ctx, p.collection, p.itemKey, p.field) })),
    samples: candidateSamplePoints(ctx.plan, ctx.unitOp, lib.sampleTypes).map((pt) => sampleRow(ctx.plan!, pt, ids("R"))),
    timeLimits: lib.timeLimits.map((t) => {
      const trd = trdRowFor(ctx, t.collection, t.itemKey, t.field);
      return clean({ id: ids("R"), key: t.key, label: t.label, trd, value: trd && trd.status === "established" ? trd.text : undefined, unit: trd && trd.status === "established" ? trd.unit : undefined, targets: [] });
    }),
    cmoFields: [...lib.cmoFields],
    note: lib.note,
    forms: lib.forms ? structuredClone(lib.forms) : undefined,
  });
}

export interface BlockProposal {
  block: MbrLibraryBlock;
  /** Why it is offered, in words. */
  reason: string;
  /** Ticked in the start form. Only an offer: the author confirms. */
  ticked: boolean;
}

/**
 * The blocks offered for one unit operation. A block is ticked only when a source the author chose backs it: the TRD record holds a
 * parameter the block pulls, or the sampling plan has sample points for it. With a blank start nothing is ticked.
 */
export function proposeBlocks(library: readonly MbrLibraryBlock[], unitOp: string | undefined, trd: TrdDocument | undefined, plan: SamplingPlan | undefined): BlockProposal[] {
  const here = library.filter((b) => b.unitOps.length === 0 || (unitOp !== undefined && b.unitOps.includes(unitOp)));
  const step = trd?.steps.find((s) => s.key === unitOp);
  return here.map((block) => {
    const trdHits = step ? [...block.params, ...block.timeLimits].filter((p) => step.items.some((i) => i.collection === p.collection && i.key === p.itemKey)).length : 0;
    const sampleHits = candidateSamplePoints(plan, unitOp, block.sampleTypes).length;
    const parts = [trdHits ? `the TRD holds ${trdHits} of its values` : "", sampleHits ? `the sampling plan has ${sampleHits} sample point${sampleHits === 1 ? "" : "s"} here` : ""].filter(Boolean);
    return { block, reason: parts.length ? `Offered because ${parts.join(" and ")}.` : "Library block for this unit operation.", ticked: parts.length > 0 };
  });
}


// ------------------------------------------------------------------ blocks

export function addBlockFromLibrary(project: Project, recordId: string, sectionId: string, lib: MbrLibraryBlock, actor: Actor, index?: number): { project: Project; blockId: string } {
  let blockId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const s = sectionOf(rec, sectionId);
    const block = instantiateBlock(lib, ids, { unitOp: s.unitOp, trd: trdOf(project, rec), plan: planOf(project, rec), at: actor.at });
    blockId = block.id;
    const at = index === undefined ? s.blocks.length : Math.max(0, Math.min(index, s.blocks.length));
    s.blocks.splice(at, 0, block);
    // A block with places for samples gets its sampling steps from the sample rows the section already holds. (A sample table added after
    // the process blocks cannot see their places: the rows then show as open items until a step names them.)
    placeSampleSteps(s, s.blocks.map((b) => (b.id === block.id ? lib : undefined)), planOf(project, rec), ids, new Set([block.id]));
    return { action: "mbr_block_add", path: rowPath(rec, s, block), detail: `Block "${block.title}" (library version ${lib.version}) added to "${s.title}" in ${rec.id}`, after: { title: block.title } };
  });
  return { project: out, blockId };
}

export function addCustomBlock(project: Project, recordId: string, sectionId: string, input: { title: string }, actor: Actor): { project: Project; blockId: string } {
  let blockId = "";
  const out = mutate(project, recordId, actor, (rec, ids) => {
    const s = sectionOf(rec, sectionId);
    const title = text(input.title);
    if (!title) throw new MbrError("The block needs a title");
    blockId = ids("BL");
    s.blocks.push({ id: blockId, title, steps: [], params: [], samples: [], timeLimits: [], cmoFields: [] });
    return { action: "mbr_block_add", path: `mbr.${rec.id}.${s.id}.${blockId}`, detail: `Block "${title}" (written here, not from the library) added to "${s.title}" in ${rec.id}`, after: { title } };
  });
  return { project: out, blockId };
}

export interface BlockPatch {
  title?: string;
  note?: string;
  cmoFields?: string[];
}

export function updateBlock(project: Project, recordId: string, blockId: string, patch: BlockPatch, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block } = blockLoc(rec, blockId);
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    if (patch.title !== undefined) {
      const t = text(patch.title);
      if (!t) throw new MbrError("The block needs a title");
      if (t !== block.title) {
        before.title = block.title;
        after.title = t;
        block.title = t;
      }
    }
    if (patch.note !== undefined) {
      const n = text(patch.note) || undefined;
      if (n !== block.note) {
        before.notes = block.note;
        after.notes = n;
        if (n === undefined) delete block.note;
        else block.note = n;
      }
    }
    if (patch.cmoFields !== undefined) {
      const f = patch.cmoFields.map(text).filter(Boolean);
      if (JSON.stringify(f) !== JSON.stringify(block.cmoFields)) {
        before.cmoFields = block.cmoFields.join("; ") || undefined;
        after.cmoFields = f.join("; ") || undefined;
        block.cmoFields = f;
      }
    }
    if (Object.keys(after).length === 0) return undefined;
    return { action: "mbr_block_update", path: rowPath(rec, section, block), detail: `Block "${block.title}" edited in ${rec.id}`, before, after };
  });
}

/** Moves a block one place. At the edge of a section it moves into the neighbouring section (to its end or start). */
export function moveBlock(project: Project, recordId: string, blockId: string, delta: -1 | 1, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block, index } = blockLoc(rec, blockId);
    const j = index + delta;
    let where = "";
    if (j >= 0 && j < section.blocks.length) {
      section.blocks.splice(index, 1);
      section.blocks.splice(j, 0, block);
      where = `in "${section.title}"`;
    } else {
      const si = rec.sections.indexOf(section) + delta;
      const target = rec.sections[si];
      if (!target) return undefined;
      section.blocks.splice(index, 1);
      if (delta < 0) target.blocks.push(block);
      else target.blocks.unshift(block);
      where = `to "${target.title}"`;
    }
    return { action: "mbr_block_move", path: `mbr.${rec.id}.${block.id}`, detail: `Block "${block.title}" moved ${delta < 0 ? "up" : "down"} ${where} in ${rec.id}` };
  });
}

export function removeBlock(project: Project, recordId: string, blockId: string, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec) => {
    const { section, block } = blockLoc(rec, blockId);
    section.blocks = section.blocks.filter((b) => b.id !== blockId);
    return { action: "mbr_block_remove", path: rowPath(rec, section, block), detail: `Block "${block.title}" removed from "${section.title}" in ${rec.id}`, before: { title: block.title, steps: block.steps.map((s) => s.text).join(" | ") || undefined, blocks: block } };
  });
}

/**
 * Brings a block up to the library version. The step text, title, note and CMO list become the library's (the earlier text is kept in
 * the change log); steps keep their ids by position, so cross-references to them survive. Parameter and time-limit rows are matched by
 * key: existing rows keep everything the author entered, rows the library gained are added, rows it dropped stay (removing a row is
 * the author's decision). Sample rows are untouched: the sampling plan owns them.
 */
export function updateBlockFromLibrary(project: Project, recordId: string, blockId: string, lib: MbrLibraryBlock, actor: Actor): Project {
  return mutate(project, recordId, actor, (rec, ids) => {
    const { section, block } = blockLoc(rec, blockId);
    if (block.libraryId !== lib.id) throw new MbrError(`Block ${blockId} was not made from library block ${lib.id}`);
    if (block.libraryVersion === lib.version) return undefined;
    const before = { title: block.title, steps: block.steps.map((s) => s.text).join(" | ") || undefined, cmoFields: block.cmoFields.join("; ") || undefined, notes: block.note };
    const ctx: BlockContext = { unitOp: section.unitOp, trd: trdOf(project, rec), plan: planOf(project, rec), at: actor.at };
    block.title = lib.title;
    block.steps = lib.steps.map((t, i) => ({ id: block.steps[i]?.id ?? ids("ST"), text: t }));
    block.cmoFields = [...lib.cmoFields];
    if (lib.forms) block.forms = structuredClone(lib.forms);
    else delete block.forms;
    if (lib.note) block.note = lib.note;
    else delete block.note;
    for (const p of lib.params) {
      if (block.params.some((r) => r.key === p.key)) continue;
      block.params.push(clean({ id: ids("R"), key: p.key, label: p.label, trd: trdRowFor(ctx, p.collection, p.itemKey, p.field) }));
    }
    for (const t of lib.timeLimits) {
      if (block.timeLimits.some((r) => r.key === t.key)) continue;
      const trd = trdRowFor(ctx, t.collection, t.itemKey, t.field);
      block.timeLimits.push(clean({ id: ids("R"), key: t.key, label: t.label, trd, value: trd && trd.status === "established" ? trd.text : undefined, unit: trd && trd.status === "established" ? trd.unit : undefined, targets: [] }));
    }
    const used = block.libraryVersion;
    block.libraryVersion = lib.version;
    const after = { title: block.title, steps: block.steps.map((s) => s.text).join(" | ") || undefined, cmoFields: block.cmoFields.join("; ") || undefined, notes: block.note };
    return { action: "mbr_block_library_update", path: rowPath(rec, section, block), detail: `Block "${block.title}" updated from library version ${used ?? "?"} to ${lib.version} in ${rec.id}`, before, after };
  });
}

/** What changed between the version a block was made from and the library's current one (for the review before updating). */
export function libraryDifference(block: MbrBlock, lib: MbrLibraryBlock): { titleChanged: boolean; stepsAdded: number; stepsRemoved: number; stepsChanged: number; paramsAdded: string[] } {
  const old = block.libraryVersion !== undefined ? blockVersion(lib, block.libraryVersion) : undefined;
  const mine = block.steps.map((s) => s.text);
  const n = Math.min(mine.length, lib.steps.length);
  let changed = 0;
  for (let i = 0; i < n; i++) if (mine[i] !== lib.steps[i]) changed++;
  return {
    titleChanged: Boolean(old && old.title !== lib.title) || block.title !== lib.title,
    stepsAdded: Math.max(0, lib.steps.length - mine.length),
    stepsRemoved: Math.max(0, mine.length - lib.steps.length),
    stepsChanged: changed,
    paramsAdded: lib.params.filter((p) => !block.params.some((r) => r.key === p.key)).map((p) => p.label),
  };
}

