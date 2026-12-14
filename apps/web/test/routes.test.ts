// The route table (src/routes.ts) replaced a 39-branch if/else chain in App.tsx and the separate lists in page-trail.ts, chain.ts and
// nav.tsx. This test is the record of how every address behaved BEFORE the switch: for each path, the page it shows, whether it needs an
// open project, its module, its breadcrumb trail, its stage in the document chain and the menu entry it lights up. It was written and passed
// against the old code first; the same rows must hold for the table. The old "needs a project" rule is kept below as a frozen copy so the
// rows themselves stay checked against the original logic, not only against the new table.
import { moduleOfPath } from "@gap/process-model";
import { describe, expect, it } from "vitest";
import { chainStageOf } from "../src/chain";
import { isCurrentPath } from "../src/nav";
import { pageTrail, type Trail } from "../src/page-trail";
import { findRoute, moduleOf, needsProject, ROUTES } from "../src/routes";

type Part = string | [string, string];
interface Row {
  path: string;
  /** The page component App showed for the path (the ROUTES page key). */
  page: string;
  needsProject: boolean;
  /** The module whose "not included" box replaces the page; undefined = none. */
  module?: string;
  /** [belongs to the open project, ...parts]; a part is a plain label or [label, link path]. Undefined = no breadcrumb. */
  trail?: [boolean, ...Part[]];
  stage?: string;
  /** The menu entry the page lights up besides its own path. */
  menu?: string;
}

const D = "Documents";
const L = "Library";
const GAP: Part = ["Gap assessment", "/scope"];
const TRD: Part = ["TRD", "/trd"];
const SAMPLING: Part = ["Sampling plan", "/sampling"];
const MBR: Part = ["Batch record", "/mbr"];
const RISK: Part = ["Risk assessment", "/risk"];

export const ROWS: Row[] = [
  { path: "/", page: "HomePage", needsProject: false },
  { path: "/gap", page: "GapPage", needsProject: false },
  { path: "/gap/import", page: "GapImportPage", needsProject: false, trail: [false, D, ["Gap assessment", "/gap"], "Upload a gap assessment"] },
  { path: "/about", page: "AboutPage", needsProject: false },
  { path: "/glossary", page: "GlossaryPage", needsProject: false },
  { path: "/myfiles", page: "MyFilesPage", needsProject: false },
  { path: "/scope", page: "ScopePage", needsProject: true, stage: "gap", trail: [true, D, "Gap assessment"] },
  { path: "/interview", page: "InterviewPage", needsProject: true, stage: "gap", trail: [true, D, GAP, "Interview"] },
  { path: "/interview/areas", page: "AreasPage", needsProject: true, trail: [true, D, GAP, ["Interview", "/interview"], "Your areas"] },
  { path: "/compare", page: "ComparePage", needsProject: true, stage: "gap", trail: [true, D, GAP, "Side by side"] },
  { path: "/register", page: "RegisterPage", needsProject: true, stage: "gap", trail: [true, D, GAP, "Gap register"] },
  { path: "/validation", page: "ValidationPage", needsProject: true, stage: "gap", trail: [true, D, GAP, "Validation"] },
  { path: "/document", page: "DocumentPage", needsProject: true, stage: "gap", trail: [true, D, GAP, "Document"] },
  { path: "/trd-seed", page: "TrdSeedPage", needsProject: true, trail: [true, D, TRD, "TRD seed"] },
  { path: "/sampling/tables", page: "SamplingTablesPage", needsProject: false, module: "sampling", menu: "/sampling", trail: [false, D, SAMPLING, "Sampling tables"] },
  { path: "/sampling/subsections", page: "SamplingSubsectionsPage", needsProject: false, module: "sampling", menu: "/sampling", trail: [false, D, SAMPLING, "Subsection library"] },
  { path: "/sampling/expected", page: "ExpectedStudiesPage", needsProject: false, module: "sampling", menu: "/sampling", trail: [false, D, SAMPLING, "Expected studies"] },
  { path: "/sampling/import", page: "SamplingImportPage", needsProject: true, module: "sampling", menu: "/sampling", trail: [true, D, SAMPLING, "Upload a sampling plan"] },
  { path: "/sampling", page: "SamplingPage", needsProject: true, module: "sampling", stage: "sampling", trail: [true, D, "Sampling plan"] },
  { path: "/risk/methods", page: "RiskMethodsPage", needsProject: false, module: "risk", menu: "/risk", trail: [false, D, RISK, "Risk methods"] },
  { path: "/risk", page: "RiskPage", needsProject: true, module: "risk", stage: "risk", trail: [true, D, "Risk assessment"] },
  { path: "/excipient/library", page: "ExcipientLibraryPage", needsProject: false, module: "excipient", menu: "/excipient", trail: [false, D, ["Excipient assessment", "/excipient"], "Excipient library"] },
  { path: "/excipient", page: "ExcipientPage", needsProject: true, module: "excipient", stage: "excipient", trail: [true, D, "Excipient assessment"] },
  { path: "/trd/writeups", page: "TrdLibraryPage", needsProject: false, module: "trd", menu: "/trd", trail: [false, D, TRD, "Process descriptions"] },
  { path: "/trd/import", page: "TrdImportPage", needsProject: true, module: "trd", menu: "/trd", trail: [true, D, TRD, "Upload a TRD"] },
  { path: "/trd", page: "TrdPage", needsProject: true, module: "trd", stage: "trd", trail: [true, D, "TRD"] },
  { path: "/mbr/library", page: "MbrLibraryPage", needsProject: false, module: "mbr", menu: "/mbr", trail: [false, D, MBR, "Ready-made steps"] },
  { path: "/mbr/view", page: "MbrProcessViewPage", needsProject: true, module: "mbr", stage: "view", menu: "/mbr", trail: [true, D, MBR] },
  { path: "/mbr", page: "MbrPage", needsProject: true, module: "mbr", stage: "mbr", trail: [true, D, "Batch record"] },
  { path: "/builder", page: "BuilderPage", needsProject: true, trail: [true, L, "Builder"] },
  { path: "/model", page: "BuilderPage", needsProject: true, menu: "/builder", trail: [true, L, "Builder"] },
  { path: "/sources", page: "SourcesPage", needsProject: true, trail: [true, L, "Sources"] },
  { path: "/tbd", page: "TbdPage", needsProject: true, trail: [true, D, "Open items"] },
  { path: "/changes", page: "ChangesPage", needsProject: true, trail: [true, "Change log"] },
  { path: "/versions/compare", page: "VersionComparePage", needsProject: true, menu: "/versions" },
  { path: "/versions", page: "VersionsPage", needsProject: true, trail: [true, "Version history"] },
  { path: "/stage-review", page: "StageReviewPage", needsProject: true, menu: "/versions", trail: [true, ["Version history", "/versions"], "Stage review"] },
  { path: "/templates", page: "TemplatesPage", needsProject: false, trail: [false, L, "Templates"] },
  { path: "/guidance", page: "GuidancePage", needsProject: false, trail: [false, L, "Guidance"] },
  { path: "/saved-answers", page: "SavedAnswersPage", needsProject: false, trail: [false, L, "Saved answers"] },
  { path: "/templates/t-1/mapping", page: "MappingPage", needsProject: true, menu: "/templates", trail: [false, L, ["Templates", "/templates"], "Heading placement"] },
  { path: "/templates/t-1/trd-match", page: "TrdMatchPage", needsProject: false, module: "trd", menu: "/templates", trail: [false, L, ["Templates", "/templates"], "Match your headings"] },
  // Addresses that match nothing: Home is shown (404 behaviour), a project is asked for, and a module prefix still names its module.
  { path: "/no-such-page", page: "HomePage", needsProject: true },
  { path: "/risk/no-such-page", page: "HomePage", needsProject: true, module: "risk" },
  { path: "/templates/t-1/other", page: "HomePage", needsProject: true },
];

export function expectedTrail(r: Row): Trail | undefined {
  if (!r.trail) return undefined;
  const [project, ...parts] = r.trail;
  return { project, parts: parts.map((p) => (typeof p === "string" ? { label: p } : { label: p[0], path: p[1] })) };
}

/** The menu entries (App.tsx groups) plus the few the tests name; isCurrentPath(item, path) is checked for every pair. */
export const MENU_ITEMS = ["/scope", "/gap", "/trd", "/sampling", "/mbr", "/risk", "/excipient", "/tbd", "/templates", "/guidance", "/saved-answers", "/sources", "/builder", "/versions", "/changes"];

/** The old "needs an open project" rule of App.tsx, copied unchanged: every address is a project page except these. */
const TRD_MATCH_PATH = /^\/templates\/([^/]+)\/trd-match$/;
function oldNeedsProject(path: string): boolean {
  return path !== "/" && path !== "/gap" && path !== "/gap/import" && path !== "/templates" && path !== "/guidance" && path !== "/saved-answers" && path !== "/sampling/tables" && path !== "/sampling/subsections" && path !== "/sampling/expected" && path !== "/risk/methods" && path !== "/mbr/library" && path !== "/excipient/library" && path !== "/trd/writeups" && path !== "/myfiles" && path !== "/about" && path !== "/glossary" && !TRD_MATCH_PATH.test(path);
}

describe("route behaviour recorded before the route table", () => {
  it("the old needs-a-project rule gives the recorded answer for every row", () => {
    for (const r of ROWS) expect(oldNeedsProject(r.path), r.path).toBe(r.needsProject);
  });

  it("the module registry gives the recorded module for every row (the trd-match page names TRD itself)", () => {
    for (const r of ROWS) expect(moduleOfPath(r.path)?.id ?? (TRD_MATCH_PATH.test(r.path) ? "trd" : undefined), r.path).toBe(r.module);
  });

  it("breadcrumb trail of every row", () => {
    for (const r of ROWS) expect(pageTrail(r.path), r.path).toEqual(expectedTrail(r));
  });

  it("chain stage of every row", () => {
    for (const r of ROWS) expect(chainStageOf(r.path), r.path).toBe(r.stage);
  });

  it("menu entry lit by every row (own path, plus the entry it belongs to)", () => {
    for (const r of ROWS) {
      for (const item of MENU_ITEMS) expect(isCurrentPath(item, r.path), `${item} on ${r.path}`).toBe(item === r.path || item === r.menu);
    }
  });

  // The route table itself: the same rows, read through the functions the app uses.
  it("the table gives the recorded page for every row (an address with no row shows Home)", () => {
    for (const r of ROWS) expect(findRoute(r.path)?.route.page ?? "HomePage", r.path).toBe(r.page);
  });

  it("the table gives the recorded needs-a-project answer for every row", () => {
    for (const r of ROWS) expect(needsProject(r.path), r.path).toBe(r.needsProject);
  });

  it("the table gives the recorded module for every row", () => {
    for (const r of ROWS) expect(moduleOf(r.path), r.path).toBe(r.module);
  });

  it("every row of the table is covered by a recorded address", () => {
    const covered = new Set(ROWS.map((r) => findRoute(r.path)?.route));
    for (const route of ROUTES) expect(covered.has(route), String(route.page)).toBe(true);
  });

  it("an address with an id gives the id still encoded, for the page to decode", () => {
    expect(findRoute("/templates/a%20b/mapping")?.id).toBe("a%20b");
    expect(findRoute("/templates/a%20b/trd-match")?.id).toBe("a%20b");
  });
});
