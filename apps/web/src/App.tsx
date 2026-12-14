import { useTemplates } from "./templates-store";
import { STORAGE_PHRASE_BROWSER, STORAGE_PHRASE_SERVER } from "@gap/engine";
import { useEffect, useRef } from "react";
import { HomePage } from "./pages/HomePage";
import { NeedsProject } from "./pages/NeedsProject";
import { NoticeFooter, NoticeStrip } from "./components";
import { AppHeader } from "./header";
import type { NavGroup } from "./nav";
import { GAP_STEPS } from "./next-step";
import { DocChainBar } from "./DocChain";
import { chainStageOf } from "./chain";
import { GapStepFooter, gapStepIndex } from "./steps";
import { href, useRoute } from "./router";
import { PAGES } from "./route-pages";
import { findRoute, moduleOf, needsProject } from "./routes";
import { TourHost } from "./tour";
import { ConflictDialog, ServerGate, useIsRemote } from "./server/ServerUi";
import { SERVER_MODE } from "./server/mode";
import { useSession } from "./server/session-store";
import { useModuleAllowed } from "./module-access";
import { moduleInfo, type ModuleId } from "@gap/process-model";
import { useStore } from "./store";
import { VersionBanner } from "./version-ui";

/**
 * Shown instead of a module's pages on an account that does not include the module (server mode). It says so first, even when no project is
 * open: asking for a project to open a page that can never open was a detour to a dead end (EOU-41). It also says what still works and links
 * back to Home, so the page is not the end of the road (EOU-42). The first sentence is the same for every module.
 */
function ModuleNotIncluded({ id }: { id: ModuleId }) {
  const m = moduleInfo(id);
  return (
    <section className="card stack" data-testid={`${id}-not-included`}>
      <h1>{m?.pageTitle ?? id}</h1>
      <p>This account does not include the {m?.pageName ?? id} module. Ask the administrator to add it.</p>
      <p className="muted">Everything else in your account works as before. Home shows the documents you can start.</p>
      <p>
        <a className="btn" href={href("/")}>
          Back to Home
        </a>
      </p>
    </section>
  );
}

/** In server mode the app opens behind the sign-in page; the static build (GitHub Pages) has no sign-in and no network calls. */
export function App() {
  if (SERVER_MODE) {
    return (
      <ServerGate>
        <AppShell />
      </ServerGate>
    );
  }
  return <AppShell />;
}

function AppShell() {
  const route = useRoute();
  const remote = SERVER_MODE && useIsRemote();
  const { ready, project, error, status, init, clearError } = useStore();
  // A module is always on in the static demo. On the server it needs the module on the account; the menu entry is hidden without it,
  // and the server refuses the data calls too.
  const samplingAllowed = useModuleAllowed("sampling");
  const riskAllowed = useModuleAllowed("risk");
  const trdAllowed = useModuleAllowed("trd");
  const mbrAllowed = useModuleAllowed("mbr");
  const excipientAllowed = useModuleAllowed("excipient");

  useEffect(() => {
    void init();
  }, [init]);

  // A TRD that follows a template's headings counts its empty headings as open items, and the template lives in the library, not in the project. The page waits
  // for the library (a moment) so the TRD's open-item number is never shown wrong first and then changed (trd-template-source.ts).
  const templatesReady = useTemplates((t) => t.ready);
  const followsTemplate = !!project?.trd.documents.some((d) => d.templateChoice?.kind === "mapped" && d.templateChoice.templateId);
  const pageReady = ready && !(followsTemplate && !templatesReady);
  useEffect(() => {
    if (followsTemplate) void useTemplates.getState().load();
  }, [followsTemplate]);

  // The hidden announcement area keeps its last message until something replaces it, so "Batch record created" was still there when a
  // tester reached My files. A message belongs to the page it was made on: it is cleared on the next page change, unless it was made in the
  // same moment as the change (an action that opens a new page announces its result there, and that has to be heard).
  const statusAt = useRef(0);
  useEffect(() => {
    statusAt.current = Date.now();
  }, [status]);

  // Move focus to the main heading on page change, for keyboard and screen reader users.
  // A page that has already put focus somewhere inside the main area (the interview card does) keeps it.
  useEffect(() => {
    const main = document.getElementById("main");
    if (!main?.contains(document.activeElement) || document.activeElement === main) main?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    // "Demo opened: ..." belongs to the visit to Home that followed the click; it is gone once the user goes anywhere else.
    if (route.path !== "/") useStore.setState({ homeFlash: "", listNote: null });
    if (Date.now() - statusAt.current > 1500) useStore.setState({ status: "" });
  }, [route.path]);

  // Which pages open without a project (the template library, the guidance library, the module libraries, Home, About) is a column of the route table.
  const needsAProject = needsProject(route.path);
  // Documents run in chain order (gap assessment, TRD, sampling plan, batch record), each with a line saying what it is for. They are all
  // optional: the order is a suggestion about which document feeds the next, never a rule. Risk and the TBD list sit alongside the chain.
  // Version history and the Change log are not here either (EOU-36): they belong to the open project, not to the library, so they are reached from the
  // version chip in the header and from the project's panel on Home. Their addresses (#/versions, #/changes) still open.
  // The module libraries are not here: they have a "Library" button on their own module's pages (see ModuleLibraryLinks).
  const groups: NavGroup[] = [
    {
      label: "Documents",
      items: [
        {
          path: "/scope",
          label: "Gap assessment",
          num: 1,
          plain: true,
          desc: "Compare the sending and receiving unit and list the gaps.",
          // The gap assessment's own page (what it does, and the Getting started checklist) comes first in its list, before the six steps.
          covers: ["/gap", "/gap/import", ...GAP_STEPS.map((s) => s.path)],
          children: [{ path: "/gap", label: "Getting started" }, ...GAP_STEPS.map((s) => ({ path: s.path, label: s.label }))],
        },
        ...(trdAllowed ? [{ path: "/trd", label: "TRD", num: 2, desc: "Technical requirements document. Start from this project or blank." }] : []),
        ...(samplingAllowed ? [{ path: "/sampling", label: "Sampling plan", num: 3, desc: "Where and when to sample in the PPQ (process performance qualification) batches." }] : []),
        ...(mbrAllowed ? [{ path: "/mbr", label: "Batch record", num: 4, desc: "The step-by-step instruction for making one batch. Also opens the Process view." }] : []),
      ],
      sub: {
        heading: "Alongside",
        items: [
          ...(riskAllowed ? [{ path: "/risk", label: "Risk assessment", desc: "Rate risks with a method you choose." }] : []),
          ...(excipientAllowed ? [{ path: "/excipient", label: "Excipient assessment", desc: "Compare the excipients between the sending and the receiving site." }] : []),
          { path: "/tbd", label: "Open items", desc: "Every value still to be decided, with owner and due date." },
        ],
      },
    },
    {
      label: "Library",
      items: [
        { path: "/templates", label: "Templates", desc: "Your own Word or PDF templates, to choose when you create a Word document." },
        { path: "/guidance", label: "Guidance", desc: "Official regulations and guidance, to read the source text behind a gap." },
        { path: "/saved-answers", label: "Saved answers", desc: "Your own sets of interview answers, to offer to another project." },
        { path: "/sources", label: "Sources", desc: "Where each answer came from." },
        { path: "/builder", label: "Builder", desc: "Advanced view; the Interview is easier." },
      ],
    },
  ];
  const module = moduleOf(route.path);
  const allowedByModule: Partial<Record<ModuleId, boolean>> = { sampling: samplingAllowed, risk: riskAllowed, trd: trdAllowed, mbr: mbrAllowed, excipient: excipientAllowed };
  const notIncluded: React.ReactNode = module && allowedByModule[module] === false ? <ModuleNotIncluded id={module} /> : null;
  let page: React.ReactNode;
  if (!pageReady) page = <p className="muted">Loading…</p>;
  // A project page with no project open used to show Home with a one-line notice, which looked as if the menu click had done nothing. The box
  // names the page that was asked for and offers the ways to open a project right there.
  // A module this account does not include is said first, with or without a project (the box below would only offer to open one for a page that cannot open).
  else if (notIncluded) page = notIncluded;
  else if (needsAProject && !project) page = <NeedsProject path={route.path} />;
  // Every other address: the row of the route table names the page; an address with no row shows Home.
  else {
    const match = findRoute(route.path);
    page = match ? PAGES[match.page]({ params: route.params, id: match.id }) : <HomePage />;
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <NoticeStrip storage={remote ? STORAGE_PHRASE_SERVER : STORAGE_PHRASE_BROWSER} />
      <AppHeader routePath={route.path} groups={groups} />
      {ready && project && <VersionBanner />}
      {error && (
        <div className="alert" role="alert">
          <span>{error}</span>
          <button className="btn small" onClick={clearError}>
            Dismiss
          </button>
        </div>
      )}
      <main id="main" tabIndex={-1}>
        {/* The chain strip, the gap steps and the module library buttons are part of each page's header (PageHeader), under its title. */}
        {page}
        {pageReady && project && gapStepIndex(route.path) >= 0 && <GapStepFooter path={route.path} />}
        {/* The start steps of a TRD have their own Back and Continue buttons; a second Back / Next bar under them points away from the step the person is on. */}
        {pageReady && project && chainStageOf(route.path) && !(route.path === "/trd" && ["1", "2", "3"].includes(route.params.get("step") ?? "")) && <DocChainBar route={route} />}
      </main>
      <div className="visually-hidden" aria-live="polite">
        {status}
      </div>
      <NoticeFooter />
      <TourHost routePath={route.path} />
      {SERVER_MODE && remote && <ConflictDialog />}
    </>
  );
}
