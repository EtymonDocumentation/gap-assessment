import { designReviewLine, type DesignReviewView } from "@gap/sampling";
import type { Project } from "@gap/process-model";
import { excipientAssessments } from "@gap/process-model";
import type { Assessment } from "../gap/compare";
import { interviewCounts, scopeRecorded } from "./next-step";
import { openItemCount, openItemsCount, openItemsCountOrNone, type RulesEnv } from "./open-count";
import { planDesignReview } from "../sampling/sampling-review";
import { isAnswered } from "../gap/sequencer";
import { plural } from "../shared/text";
import type { TrdTemplateFor } from "../trd/trd-document";

// Pure rule, kept out of the UI so it can be tested without React. Which stage an address belongs to is the web route table's job
// (routes.ts, stageOf); the catalog and the expected list come in as RulesEnv, because this package cannot read them itself.

/**
 * The document chain: gap assessment, TRD, sampling plan, batch record, Process view. It is a map of how the documents lead to each
 * other, not a workflow. Every stage is optional (a TRD can start blank, the gap assessment can be skipped), nothing is blocked or
 * required, and a stage that is not started says so in plain words. All status text is derived from the project, so it reads the
 * same in the browser-only build and in server mode.
 */
export type ChainId = "gap" | "risk" | "excipient" | "trd" | "sampling" | "mbr" | "view";

/** The stages that sit beside the chain: shown in the strip, with no number and never the Back or Next document. */
export const ALONGSIDE_STAGES: readonly ChainId[] = ["risk", "excipient"];

/** Which modules the account may use. The gap assessment and the chain itself are always there. */
export interface ChainAllowed {
  trd: boolean;
  sampling: boolean;
  mbr: boolean;
  risk: boolean;
  /** The excipient assessment. Absent counts as not included. */
  excipient?: boolean;
}

export interface ChainLink {
  label: string;
  path: string;
  params?: Record<string, string>;
}

export interface ChainStage extends ChainLink {
  id: ChainId;
  /** The stage's own name, without "Next:" or "Back:". */
  name: string;
  status: string;
  current: boolean;
}

export interface ChainBar {
  back?: ChainLink;
  next?: ChainLink;
  /** Shown when there is no next link, e.g. the Process view opens from a batch record. */
  nextNote?: string;
  /** "Optional" reminder under the Next link. */
  hint?: string;
  /** Documents that already use the one on screen (batch records built from this TRD or plan). */
  related?: { heading: string; links: ChainLink[] };
}

/** Which stage an address belongs to (the web route table, routes.ts): given in, because this package knows no routes. */
export type StageOf = (path: string) => ChainId | undefined;

/** What the chain needs besides the project: the route table's lookup, and (for the strip's statuses) the catalog and expected list. */
export interface ChainEnv extends RulesEnv {
  stageOf: StageOf;
}

export interface ChainRoute {
  path: string;
  params: URLSearchParams;
}

const NAMES: Record<ChainId, string> = { gap: "Gap assessment", risk: "Risk assessment", excipient: "Excipient assessment", trd: "TRD", sampling: "Sampling plan", mbr: "Batch record", view: "Process view" };

function gapStatus(project: Project, a: Assessment | null): string {
  if (!a) return "Not started";
  const total = a.instances.length;
  const answered = a.instances.filter((i) => isAnswered(project, i)).length;
  if (answered === 0 && !scopeRecorded(project)) return "Not started";
  // "To be decided" answers count as still open here as everywhere else (see interviewCounts).
  const counts = interviewCounts(project, a.instances);
  if (total > 0 && counts.open > 0) return `${counts.known} of ${total} questions answered, ${openItemsCountOrNone(a.openItems.length)}`;
  const differences = a.gaps.filter((g) => g.category !== "equivalent").length;
  return plural(differences, "difference", "differences");
}

function trdStatus(project: Project, trdTemplate: TrdTemplateFor | undefined, env: RulesEnv): string {
  const docs = project.trd.documents;
  if (docs.length === 0) return "Not started";
  // The one TRD count (open-count.ts): entries still open plus blank fields in the descriptions, the same number the TRD page header shows.
  const open = docs.reduce((n, d) => n + openItemCount(project, "trd", d.id, { ...env, trdTemplate }), 0);
  const name = docs.length === 1 ? docs[0]!.id : `${docs.length} TRDs`;
  return `${name}, ${openItemsCountOrNone(open)}`;
}

/** The excipient stage: the assessment ids, then the one open-items count the assessment's own pages use (open-count.ts). */
function excipientStatus(project: Project, env: RulesEnv): string {
  const list = excipientAssessments(project);
  if (list.length === 0) return "Not started";
  const open = list.reduce((n, x) => n + openItemCount(project, "excipient", x.id, env), 0);
  const name = list.length === 1 ? list[0]!.id : `${list.length} assessments`;
  return `${name}, ${openItemsCountOrNone(open)}`;
}

function countStatus(ids: string[], many: string): string {
  if (ids.length === 0) return "Not started";
  return ids.length === 1 ? ids[0]! : `${ids.length} ${many}`;
}

/**
 * The sampling stage: the plan ids, plus how many design review questions are still open (unanswered or to look at again), so the
 * strip says when the team has questions to answer. A project with several plans shows the total.
 */
function samplingStatus(project: Project, env: RulesEnv): string {
  const base = countStatus(project.sampling.plans.map((p) => p.id), "plans");
  const total = { questions: 0, unanswered: 0, lookAgain: 0 };
  let open = 0;
  for (const plan of project.sampling.plans) {
    // The plan page's own "Open items" number, so the card and the table agree (EOU3 row 26).
    open += openItemCount(project, "sampling", plan.id, env);
    const v = planDesignReview(env.content, project, plan, env.suggestions);
    total.questions += v.questions;
    total.unanswered += v.unanswered;
    total.lookAgain += v.lookAgain;
  }
  // One number, the plan page's "Open items", and what part of it is the design review, in the same words as the plan's Overview tab
  // ("26 open items, including 14 design review questions not answered yet"). Before, the card showed only the review part, so it read
  // as a different number from the table's.
  if (open === 0) return base;
  const review = total.unanswered + total.lookAgain === 0 ? "" : ` (including ${designReviewLine(total as DesignReviewView).replace(/^Design review: /, "design review: ")})`;
  return `${base}, ${openItemsCount(open)}${review}`;
}

/** The stages shown for this account and project, in chain order, with the route's stage marked current. */
export function chainStages(project: Project, a: Assessment | null, allowed: ChainAllowed, route: ChainRoute | undefined, trdTemplate: TrdTemplateFor | undefined, env: ChainEnv): ChainStage[] {
  return stageList(project, a, allowed, route, trdTemplate, env.stageOf, env);
}

/**
 * The stage list, with or without the status lines. The status line is the expensive part (it counts the open items of every TRD, plan and
 * excipient assessment), and Back / Next never read it: they need only the names, paths and which stage is current. So the bar asks for the list
 * without statuses (status ""), and the strip, the one place the statuses are shown, is the only caller that works them out, once per render.
 */
function stageList(project: Project, a: Assessment | null, allowed: ChainAllowed, route: ChainRoute | undefined, trdTemplate: TrdTemplateFor | undefined, stageOf: StageOf, env: RulesEnv | null): ChainStage[] {
  const st = (f: (e: RulesEnv) => string) => (env ? f(env) : "");
  const here = route ? stageOf(route.path) : undefined;
  const records = project.mbr.records;
  // The Process view needs a batch record: the one on screen, else the first. Without any, its link goes to the batch record list.
  const mbrParam = route?.params.get("mbr");
  const viewRec = records.find((r) => r.id === mbrParam) ?? records[0];
  const all: Omit<ChainStage, "current">[] = [
    { id: "gap", name: NAMES.gap, label: NAMES.gap, path: "/scope", status: st(() => gapStatus(project, a)) },
    // The risk assessment follows the gap assessment in the process but is not a link of the chain: Back / Next skip it (see chainBar).
    ...(allowed.risk
      ? [{ id: "risk" as const, name: NAMES.risk, label: NAMES.risk, path: "/risk", status: st(() => countStatus(project.risk.assessments.map((r) => r.id), "assessments")) }]
      : []),
    ...(allowed.excipient ? [{ id: "excipient" as const, name: NAMES.excipient, label: NAMES.excipient, path: "/excipient", status: st((e) => excipientStatus(project, e)) }] : []),
    ...(allowed.trd ? [{ id: "trd" as const, name: NAMES.trd, label: NAMES.trd, path: "/trd", status: st((e) => trdStatus(project, trdTemplate, e)) }] : []),
    ...(allowed.sampling
      ? [{ id: "sampling" as const, name: NAMES.sampling, label: NAMES.sampling, path: "/sampling", status: st((e) => samplingStatus(project, e)) }]
      : []),
    ...(allowed.mbr
      ? [
          { id: "mbr" as const, name: NAMES.mbr, label: NAMES.mbr, path: "/mbr", status: st(() => countStatus(records.map((r) => r.id), "records")) },
          {
            id: "view" as const,
            name: NAMES.view,
            label: NAMES.view,
            path: viewRec ? "/mbr/view" : "/mbr",
            ...(viewRec ? { params: { mbr: viewRec.id } } : {}),
            // Ease-of-use pass (EOU-30): the Process view is a tab of a batch record, not a document of its own. The strip lists it as the last
            // stage of the chain, so its status line says what it is instead of leaving "5 · Process view (you are here)" to read as a fifth document.
            status: viewRec ? "A tab of the batch record" : "A tab of a batch record, once there is one",
          },
        ]
      : []),
  ];
  return all.map((s) => ({ ...s, current: s.id === here }));
}

/**
 * Back / Next for the page on screen. The neighbour is the next allowed stage in chain order; when the page is one particular
 * document, Next goes to the document already linked to it if there is one (a batch record's own plan, the batch record built
 * from a plan), otherwise to that module's list or start.
 */
export function chainBar(project: Project, a: Assessment | null, allowed: ChainAllowed, route: ChainRoute, trdTemplate: TrdTemplateFor | undefined, env: Pick<ChainEnv, "stageOf">): ChainBar {
  // The risk assessment sits beside the chain: it is shown in the strip but is never the Back or Next document.
  // No statuses: Back / Next never show them (see stageList).
  const stages = stageList(project, a, allowed, route, trdTemplate, env.stageOf, null).filter((s) => !ALONGSIDE_STAGES.includes(s.id));
  const at = stages.findIndex((s) => s.current);
  if (at < 0) return {};
  const here = stages[at]!;
  const records = project.mbr.records;
  const link = (s: ChainStage, prefix: "Back" | "Next"): ChainLink => ({ label: `${prefix}: ${s.name}`, path: s.path, ...(s.params ? { params: s.params } : {}) });
  const bar: ChainBar = {};
  const prev = stages[at - 1];
  const next = stages[at + 1];
  const trdParam = route.params.get("trd");
  const planParam = route.params.get("plan");
  const rec = records.find((r) => r.id === route.params.get("mbr"));

  // The gap steps have their own Back / Next bar; only the last one (the document) hands over to the chain.
  if (here.id === "gap" && route.path !== "/document") return {};
  if (prev && here.id !== "gap") bar.back = link(prev, "Back");
  if (next) bar.next = link(next, "Next");

  if (here.id === "trd") {
    // A TRD is written after the gap assessment document, so Back goes to that document (not to the first step).
    bar.back = { label: "Back: Gap assessment document", path: "/document" };
    const users = records.filter((r) => trdParam && r.trdId === trdParam);
    if (users.length > 0) bar.related = { heading: `Batch records started from ${trdParam}`, links: users.map((r) => ({ label: `${r.id}: ${r.title}`, path: "/mbr", params: { mbr: r.id } })) };
  }
  if (here.id === "gap") bar.hint = "Optional. A TRD can also start blank.";
  if (here.id === "sampling") {
    const users = records.filter((r) => planParam && r.planId === planParam);
    if (users[0] && allowed.mbr) {
      bar.next = { label: `Next: Batch record ${users[0].id}`, path: "/mbr", params: { mbr: users[0].id } };
      if (users.length > 1) bar.related = { heading: `Batch records started from ${planParam}`, links: users.map((r) => ({ label: `${r.id}: ${r.title}`, path: "/mbr", params: { mbr: r.id } })) };
    }
  }
  if (here.id === "mbr") {
    if (rec) {
      const plan = project.sampling.plans.find((p) => p.id === rec.planId);
      if (plan && allowed.sampling) bar.back = { label: `Back: Sampling plan ${plan.id}`, path: "/sampling", params: { plan: plan.id } };
      const trd = project.trd.documents.find((d) => d.id === rec.trdId);
      if (trd && allowed.trd) bar.related = { heading: "Linked TRD", links: [{ label: `${trd.id}: ${trd.title}`, path: "/trd", params: { trd: trd.id } }] };
      bar.next = { label: "Next: Process view", path: "/mbr/view", params: { mbr: rec.id } };
    } else if (!records[0]) {
      delete bar.next;
      bar.nextNote = "The Process view opens from a batch record. Start one above to see it.";
    }
  }
  if (here.id === "view") {
    delete bar.next;
    if (rec) bar.back = { label: `Back: Batch record ${rec.id}`, path: "/mbr", params: { mbr: rec.id } };
  }
  return bar;
}

/**
 * The follow-on to offer once the gap assessment is under way: the first document of the chain that has nothing yet. It is shown next
 * to (never instead of) the gap step, because the project cannot show that a register was read. Risk sits beside the chain, not in it.
 */
export function thenStep(project: Project, allowed: ChainAllowed): ChainLink | null {
  if (allowed.trd && project.trd.documents.length === 0) return { label: "Start a TRD", path: "/trd" };
  if (allowed.sampling && project.sampling.plans.length === 0) return { label: "Start a sampling plan", path: "/sampling" };
  if (allowed.mbr && project.mbr.records.length === 0) return { label: "Start a batch record", path: "/mbr" };
  if (allowed.risk && project.risk.assessments.length === 0) return { label: "Start a risk assessment", path: "/risk" };
  const rec = project.mbr.records[0];
  if (allowed.mbr && rec) return { label: "Open the Process view", path: "/mbr/view", params: { mbr: rec.id } };
  return null;
}
