import { moduleOfPath, type ModuleId } from "@gap/process-model";

/**
 * The route table: every address the app answers, with everything that is known about it in one row. Before this table a page was wired in
 * five places (the if/else chain in App.tsx, its "needs a project" list, page-trail.ts, chain.ts and the sub-page rules of nav.tsx); now the
 * row says it once and those places read it.
 *
 * To add a page: add a row here and the matching one-line renderer in route-pages.tsx (a page without a renderer does not compile). The menu
 * entries themselves stay in App.tsx (they depend on which modules the account holds), but whether a sub-page lights its menu entry is the
 * row's `menu`. The module of a page comes from the module registry (process-model modules.ts): an address under a module's route base
 * names the module even when no row matches it.
 *
 * This file is a leaf: it imports no page, so the files that read the table (page-trail, chain, nav, the pages' own headers) cannot make a
 * cycle with the pages. Only route-pages.tsx imports the page components.
 */

/** One part of a breadcrumb trail. Parts with a path are links; the last part is the page itself, so it is plain text. */
export interface TrailPart {
  label: string;
  path?: string;
}

export interface Trail {
  /** True when the page belongs to the open project, so the project's name comes first. */
  project: boolean;
  parts: TrailPart[];
}

/** The stages of the document chain (chain.ts): the strip shows them, and a page of a stage shows the strip and the Back / Next bar. */
export type StageId = "gap" | "risk" | "excipient" | "trd" | "sampling" | "mbr" | "view";

export interface RouteDef {
  /** The address, or the addresses (an old address kept as an alias) that show this page. Matched exactly. */
  readonly path?: string | readonly string[];
  /** For an address with an id in it ("/templates/<id>/mapping"); the first capture group is the id, still encoded. */
  readonly pattern?: RegExp;
  /** Which page component shows it (the key of PAGES in route-pages.tsx). */
  readonly page: string;
  /**
   * A page of the open project's answers and documents. The libraries, Home and the reference pages open without a project; an address
   * that matches no row also asks for a project (it ends on Home, as it always did).
   */
  readonly needsProject: boolean;
  /** The module whose "not included" box replaces the page on an account without it. */
  readonly module?: ModuleId;
  /** The words above the page title (page-trail.ts). Absent = no breadcrumb. */
  readonly trail?: Trail;
  /** The stage of the document chain the page belongs to. */
  readonly stage?: StageId;
  /** The menu entry this page keeps lit besides its own address (a library page lights its module's entry). */
  readonly menu?: string;
}

const t = (project: boolean, ...parts: (string | TrailPart)[]): Trail => ({ project, parts: parts.map((p) => (typeof p === "string" ? { label: p } : p)) });

const DOCS = "Documents";
const LIB = "Library";
const gap: TrailPart = { label: "Gap assessment", path: "/scope" };
const trd: TrailPart = { label: "TRD", path: "/trd" };
const sampling: TrailPart = { label: "Sampling plan", path: "/sampling" };
const mbr: TrailPart = { label: "Batch record", path: "/mbr" };
const risk: TrailPart = { label: "Risk assessment", path: "/risk" };
const templates: TrailPart = { label: "Templates", path: "/templates" };

/**
 * The rows. Exact addresses are looked up first, then the patterns, so the order only matters among the patterns. An address that no row
 * matches shows Home (see findRoute's callers).
 */
export const ROUTES = [
  { path: "/", page: "HomePage", needsProject: false },
  { path: "/gap", page: "GapPage", needsProject: false },
  { path: "/gap/import", page: "GapImportPage", needsProject: false, trail: t(false, DOCS, { label: "Gap assessment", path: "/gap" }, "Upload a gap assessment") },
  { path: "/about", page: "AboutPage", needsProject: false },
  { path: "/glossary", page: "GlossaryPage", needsProject: false },
  // Only the server build has a My files page; the static build shows Home for it (route-pages.tsx).
  { path: "/myfiles", page: "MyFilesPage", needsProject: false },

  { path: "/scope", page: "ScopePage", needsProject: true, stage: "gap", trail: t(true, DOCS, "Gap assessment") },
  { path: "/interview", page: "InterviewPage", needsProject: true, stage: "gap", trail: t(true, DOCS, gap, "Interview") },
  { path: "/interview/areas", page: "AreasPage", needsProject: true, trail: t(true, DOCS, gap, { label: "Interview", path: "/interview" }, "Your areas") },
  { path: "/compare", page: "ComparePage", needsProject: true, stage: "gap", trail: t(true, DOCS, gap, "Side by side") },
  { path: "/register", page: "RegisterPage", needsProject: true, stage: "gap", trail: t(true, DOCS, gap, "Gap register") },
  { path: "/validation", page: "ValidationPage", needsProject: true, stage: "gap", trail: t(true, DOCS, gap, "Validation") },
  { path: "/document", page: "DocumentPage", needsProject: true, stage: "gap", trail: t(true, DOCS, gap, "Document") },
  { path: "/trd-seed", page: "TrdSeedPage", needsProject: true, trail: t(true, DOCS, trd, "TRD seed") },

  { path: "/sampling/tables", page: "SamplingTablesPage", needsProject: false, module: "sampling", menu: "/sampling", trail: t(false, DOCS, sampling, "Sampling tables") },
  { path: "/sampling/subsections", page: "SamplingSubsectionsPage", needsProject: false, module: "sampling", menu: "/sampling", trail: t(false, DOCS, sampling, "Subsection library") },
  { path: "/sampling/expected", page: "ExpectedStudiesPage", needsProject: false, module: "sampling", menu: "/sampling", trail: t(false, DOCS, sampling, "Expected studies") },
  { path: "/sampling/import", page: "SamplingImportPage", needsProject: true, module: "sampling", menu: "/sampling", trail: t(true, DOCS, sampling, "Upload a sampling plan") },
  { path: "/sampling", page: "SamplingPage", needsProject: true, module: "sampling", stage: "sampling", trail: t(true, DOCS, "Sampling plan") },

  // The risk assessment sits beside the chain: its page shows the strip, but it has no number and no Back / Next (chain.ts chainBar).
  { path: "/risk/methods", page: "RiskMethodsPage", needsProject: false, module: "risk", menu: "/risk", trail: t(false, DOCS, risk, "Risk methods") },
  { path: "/risk", page: "RiskPage", needsProject: true, module: "risk", stage: "risk", trail: t(true, DOCS, "Risk assessment") },

  { path: "/excipient/library", page: "ExcipientLibraryPage", needsProject: false, module: "excipient", menu: "/excipient", trail: t(false, DOCS, { label: "Excipient assessment", path: "/excipient" }, "Excipient library") },
  { path: "/excipient", page: "ExcipientPage", needsProject: true, module: "excipient", stage: "excipient", trail: t(true, DOCS, "Excipient assessment") },

  { path: "/trd/writeups", page: "TrdLibraryPage", needsProject: false, module: "trd", menu: "/trd", trail: t(false, DOCS, trd, "Process descriptions") },
  { path: "/trd/import", page: "TrdImportPage", needsProject: true, module: "trd", menu: "/trd", trail: t(true, DOCS, trd, "Upload a TRD") },
  { path: "/trd", page: "TrdPage", needsProject: true, module: "trd", stage: "trd", trail: t(true, DOCS, "TRD") },

  { path: "/mbr/library", page: "MbrLibraryPage", needsProject: false, module: "mbr", menu: "/mbr", trail: t(false, DOCS, mbr, "Ready-made steps") },
  { path: "/mbr/view", page: "MbrProcessViewPage", needsProject: true, module: "mbr", stage: "view", menu: "/mbr", trail: t(true, DOCS, mbr) },
  { path: "/mbr", page: "MbrPage", needsProject: true, module: "mbr", stage: "mbr", trail: t(true, DOCS, "Batch record") },

  // "/model" is the builder's old address; it keeps opening it and lights the Builder entry.
  { path: ["/builder", "/model"], page: "BuilderPage", needsProject: true, menu: "/builder", trail: t(true, LIB, "Builder") },
  { path: "/sources", page: "SourcesPage", needsProject: true, trail: t(true, LIB, "Sources") },
  // Open items sit under Documents, "Alongside" the chain (see the menu in App.tsx).
  { path: "/tbd", page: "TbdPage", needsProject: true, trail: t(true, DOCS, "Open items") },
  // Version history and the Change log belong to the open project (EOU-36): the trail is "<project> > Version history", not "Library > ...".
  { path: "/changes", page: "ChangesPage", needsProject: true, trail: t(true, "Change log") },
  // The comparison of two versions and the stage review are reached from the version history and keep its menu entry lit.
  { path: "/versions/compare", page: "VersionComparePage", needsProject: true, menu: "/versions" },
  { path: "/versions", page: "VersionsPage", needsProject: true, trail: t(true, "Version history") },
  { path: "/stage-review", page: "StageReviewPage", needsProject: true, menu: "/versions", trail: t(true, { label: "Version history", path: "/versions" }, "Stage review") },

  // The libraries belong to the browser, not to a project, so they open without one and their trail has no project part.
  { path: "/templates", page: "TemplatesPage", needsProject: false, trail: t(false, LIB, "Templates") },
  { path: "/guidance", page: "GuidancePage", needsProject: false, trail: t(false, LIB, "Guidance") },
  { path: "/saved-answers", page: "SavedAnswersPage", needsProject: false, trail: t(false, LIB, "Saved answers") },
  { pattern: /^\/templates\/([^/]+)\/mapping$/, page: "MappingPage", needsProject: true, menu: "/templates", trail: t(false, LIB, templates, "Heading placement") },
  // A template's "Match your headings" page for the TRD works without an open project (it then lists the whole TRD write-up library).
  // It is a TRD page, so an account without the TRD module gets the "not included" box here too.
  { pattern: /^\/templates\/([^/]+)\/trd-match$/, page: "TrdMatchPage", needsProject: false, module: "trd", menu: "/templates", trail: t(false, LIB, templates, "Match your headings") },
] as const satisfies readonly RouteDef[];

export type PageKey = (typeof ROUTES)[number]["page"];

const EXACT: ReadonlyMap<string, RouteDef> = new Map(ROUTES.flatMap((r): [string, RouteDef][] => ("path" in r ? [r.path].flat().map((p) => [p, r]) : [])));
const PATTERNED: readonly RouteDef[] = ROUTES.filter((r) => "pattern" in r);

export interface RouteMatch {
  route: RouteDef;
  /** The row's page key (the key of PAGES in route-pages.tsx). */
  page: PageKey;
  /** The id captured by a pattern row, still URL-encoded (decode it where it is used). */
  id?: string;
}

/** The row for an address, or undefined when none matches (the app then shows Home). */
export function findRoute(path: string): RouteMatch | undefined {
  const exact = EXACT.get(path);
  if (exact) return { route: exact, page: exact.page as PageKey };
  for (const route of PATTERNED) {
    const m = route.pattern!.exec(path);
    if (m) return { route, page: route.page as PageKey, id: m[1] };
  }
  return undefined;
}

/** Does the page work on the open project? An address that matches no row asks for one, as it always did. */
export function needsProject(path: string): boolean {
  return findRoute(path)?.route.needsProject ?? true;
}

/** The module whose pages these are, so an account without it sees the "not included" box. An address under a module's route base counts even without a row. */
export function moduleOf(path: string): ModuleId | undefined {
  return findRoute(path)?.route.module ?? moduleOfPath(path)?.id;
}

export function stageOf(path: string): StageId | undefined {
  return findRoute(path)?.route.stage;
}

export function trailOf(path: string): Trail | undefined {
  return findRoute(path)?.route.trail;
}

/** Does a route keep this menu entry lit besides the entry's own address? */
export function litMenuEntry(path: string): string | undefined {
  return findRoute(path)?.route.menu;
}
