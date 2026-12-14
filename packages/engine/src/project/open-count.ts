import type { DocFileType, ExcipientAssessment, Project, TrdDocument } from "@gap/process-model";
import type { ContentBundle } from "../gap/content";
import type { EffectiveSuggestions } from "./expected-list";
import { excipientOpenItems } from "../excipient/excipient-analysis";
import { mbrOpenItems } from "../mbr/mbr";
import { riskOpenItems } from "../risk/risk";
import { samplingOpenItems } from "../sampling/sampling-document";
import { trdOpenItemsFor, type TrdTemplateFor, type TrdTemplateSource } from "../trd/trd-document";
import { openBlankCount, type BlankContext } from "../trd/trd-writeup";
import { writeupsInOrder } from "../trd/trd-writeup-order";

// Pure rule, kept out of the UI so it can be tested without React. The catalog and the account's expected list are handed in (RulesEnv):
// this package sits below the content package and the web store, so it cannot read them itself.

/** What the counts and the chain status need besides the project: the catalog and the expected list with the account's changes applied. */
export interface RulesEnv {
  content: ContentBundle;
  suggestions: EffectiveSuggestions;
}

/**
 * The one "open items" count of a technical requirements document (EOU-14, EOU-15, EOU-25). Before, the chain strip and the page header
 * counted the entries of the Open items list only, the interview counted unanswered questions, and the Open items tab added "and N blank
 * fields" on the side: one TRD showed three numbers. Now a TRD has ONE number, everything still to fill: the entries of the Open items
 * list (a value not established, to be decided, provisional or a finding to look at) plus the blank fields in the text of the process
 * descriptions. The Open items tab breaks that number down, so the parts are always visible. Nothing is hidden: a count that left the blank
 * fields out would let a TRD with 25 blanks read as "no open items".
 */
export interface OpenCount {
  /** Entries of the Open items list. */
  entries: number;
  /** Blank fields in the text of the process descriptions. */
  blanks: number;
  total: number;
}

/**
 * `template` is the template the TRD follows (trd-template-source.ts), when it follows one: every heading still to complete is then one more entry.
 * Callers get it from that file only, so the number is the same everywhere.
 */
export function trdOpenCount(project: Project, d: TrdDocument, bundle: ContentBundle, template?: TrdTemplateSource): OpenCount {
  const entries = trdOpenItemsFor(project, d, template).length;
  const ctx: BlankContext = { project, doc: d, content: bundle };
  const blanks = writeupsInOrder(d).reduce((n, w) => n + openBlankCount(ctx, w), 0);
  return { entries, blanks, total: entries + blanks };
}

/**
 * The one "open items" count of an excipient assessment: the entries of excipientOpenItems (a fact not established or to be decided, a test
 * not compared yet, an excipient with no document cited). The list page, the pill, the Open items tab and the project's Open items page
 * all say this same number.
 */
export function excipientOpenCount(project: Project, a: ExcipientAssessment): number {
  return excipientOpenItems(project, a).length;
}

/** What a count may need besides the project: the template a TRD follows (see trdOpenCount). */
export interface OpenCountContext extends RulesEnv {
  trdTemplate?: TrdTemplateFor;
}

/**
 * How many open items each kind of document has, one row per kind with a list in the project (the keys are the document kinds of
 * process-model/doc-kinds.ts, so TypeScript fails here when a new kind is added until it gets its count). Each row is the number that kind's
 * own pages already show; this table only gives them one door, so the chain, Home and the pages cannot drift apart again.
 */
const COUNTS: Record<Exclude<DocFileType, "gap">, (project: Project, id: string, ctx: OpenCountContext) => number> = {
  trd: (project, id, ctx) => {
    const d = project.trd.documents.find((x) => x.id === id);
    return d ? trdOpenCount(project, d, ctx.content, ctx.trdTemplate?.(d)).total : 0;
  },
  excipient: (project, id) => {
    const a = (project.excipients?.assessments ?? []).find((x) => x.id === id);
    return a ? excipientOpenCount(project, a) : 0;
  },
  sampling: (project, id, ctx) => {
    const plan = project.sampling.plans.find((x) => x.id === id);
    return plan ? samplingOpenItems(ctx.content, project, plan, ctx.suggestions).length : 0;
  },
  mbr: (project, id, ctx) => {
    const rec = project.mbr.records.find((x) => x.id === id);
    return rec ? mbrOpenItems(project, rec, [], ctx.trdTemplate).length : 0;
  },
  risk: (project, id) => {
    const a = project.risk.assessments.find((x) => x.id === id);
    return a ? riskOpenItems(project, a).length : 0;
  },
};

/** The one open-items number of document `id` of the given kind; 0 when there is no such document. */
export function openItemCount(project: Project, kind: keyof typeof COUNTS, id: string, ctx: OpenCountContext): number {
  return COUNTS[kind](project, id, ctx);
}

/** "1 open item", "12 open items": the same words in the chain strip, the page header, the Home cards and the interview banner. */
export function openItemsCount(n: number): string {
  return `${n} open ${n === 1 ? "item" : "items"}`;
}

/** "no open items" for none, otherwise the count (the chain strip and the Home cards read "TRD-001, no open items"). */
export function openItemsCountOrNone(n: number): string {
  return n === 0 ? "no open items" : openItemsCount(n);
}
