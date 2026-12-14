import type { ReactNode } from "react";
import { AboutPage } from "./pages/project/AboutPage";
import { AreasPage } from "./pages/gap/AreasPage";
import { BuilderPage } from "./pages/gap/BuilderPage";
import { ChangesPage } from "./pages/gap/ChangesPage";
import { ComparePage } from "./pages/gap/ComparePage";
import { DocumentPage } from "./pages/gap/DocumentPage";
import { ExcipientLibraryPage } from "./pages/excipient/ExcipientLibraryPage";
import { ExcipientPage } from "./pages/excipient/ExcipientPage";
import { ExpectedStudiesPage } from "./pages/gap/ExpectedStudiesPage";
import { GapImportPage } from "./pages/gap/GapImportPage";
import { GapPage } from "./pages/gap/GapPage";
import { GlossaryPage } from "./pages/library/GlossaryPage";
import { GuidancePage } from "./pages/library/GuidancePage";
import { HomePage } from "./pages/project/HomePage";
import { InterviewPage } from "./pages/gap/InterviewPage";
import { MappingPage } from "./pages/gap/MappingPage";
import { MbrLibraryPage } from "./pages/mbr/MbrLibraryPage";
import { MbrPage } from "./pages/mbr/MbrPage";
import { MbrProcessViewPage } from "./pages/mbr/MbrProcessView";
import { MyFilesPage } from "./pages/files/MyFilesPage";
import { RegisterPage } from "./pages/gap/RegisterPage";
import { RiskMethodsPage } from "./pages/risk/RiskMethodsPage";
import { RiskPage } from "./pages/risk/RiskPage";
import { SamplingImportPage } from "./pages/sampling/SamplingImportPage";
import { SamplingPage } from "./pages/sampling/SamplingPage";
import { SamplingSubsectionsPage } from "./pages/sampling/SamplingSubsectionsPage";
import { SamplingTablesPage } from "./pages/sampling/SamplingTablesPage";
import { SavedAnswersPage } from "./pages/library/SavedAnswersPage";
import { ScopePage } from "./pages/gap/ScopePage";
import { SourcesPage } from "./pages/gap/SourcesPage";
import { StageReviewPage } from "./pages/gap/StageReviewPage";
import { TbdPage } from "./pages/gap/TbdPage";
import { TemplatesPage } from "./pages/library/TemplatesPage";
import { TrdImportPage } from "./pages/trd/TrdImportPage";
import { TrdLibraryPage } from "./pages/trd/TrdLibraryPage";
import { TrdMatchPage } from "./pages/trd/TrdMatchPage";
import { TrdPage } from "./pages/trd/TrdPage";
import { TrdSeedPage } from "./pages/trd/TrdSeedPage";
import { ValidationPage } from "./pages/gap/ValidationPage";
import { VersionComparePage } from "./pages/files/VersionComparePage";
import { VersionsPage } from "./pages/files/VersionsPage";
import type { PageKey } from "./routes";
import { SERVER_MODE } from "./server/mode";

/** What a page is given: the address's query (`?plan=...`) and, for an address with an id in it, that id still URL-encoded. */
export interface PageArgs {
  params: URLSearchParams;
  id?: string;
}

/**
 * How each row of the route table (routes.ts) is shown. The type has one entry per page key of the table, so a row without a renderer
 * (or a renderer without a row) does not compile. The "not included" box, the sign-in and the "needs an open project" box are the
 * app's job (App.tsx), not the page's.
 */
export const PAGES: Record<PageKey, (a: PageArgs) => ReactNode> = {
  HomePage: () => <HomePage />,
  GapPage: () => <GapPage />,
  GapImportPage: () => <GapImportPage />,
  AboutPage: () => <AboutPage />,
  GlossaryPage: ({ params }) => <GlossaryPage params={params} />,
  // Only the server build has a My files page (the static build has no account and no files); there the address shows Home like any other.
  MyFilesPage: ({ params }) => (SERVER_MODE ? <MyFilesPage params={params} /> : <HomePage />),
  ScopePage: () => <ScopePage />,
  InterviewPage: ({ params }) => <InterviewPage params={params} />,
  AreasPage: ({ params }) => <AreasPage params={params} />,
  ComparePage: () => <ComparePage />,
  RegisterPage: () => <RegisterPage />,
  ValidationPage: () => <ValidationPage />,
  DocumentPage: () => <DocumentPage />,
  TrdSeedPage: () => <TrdSeedPage />,
  SamplingTablesPage: () => <SamplingTablesPage />,
  SamplingSubsectionsPage: () => <SamplingSubsectionsPage />,
  ExpectedStudiesPage: () => <ExpectedStudiesPage />,
  SamplingImportPage: () => <SamplingImportPage />,
  SamplingPage: ({ params }) => <SamplingPage params={params} />,
  RiskMethodsPage: () => <RiskMethodsPage />,
  RiskPage: ({ params }) => <RiskPage params={params} />,
  ExcipientLibraryPage: () => <ExcipientLibraryPage />,
  ExcipientPage: ({ params }) => <ExcipientPage params={params} />,
  TrdLibraryPage: () => <TrdLibraryPage />,
  TrdImportPage: () => <TrdImportPage />,
  TrdPage: ({ params }) => <TrdPage params={params} />,
  MbrLibraryPage: () => <MbrLibraryPage />,
  MbrProcessViewPage: ({ params }) => <MbrProcessViewPage params={params} />,
  MbrPage: ({ params }) => <MbrPage params={params} />,
  BuilderPage: () => <BuilderPage />,
  SourcesPage: () => <SourcesPage />,
  TbdPage: () => <TbdPage />,
  ChangesPage: () => <ChangesPage />,
  VersionComparePage: ({ params }) => <VersionComparePage params={params} />,
  VersionsPage: () => <VersionsPage />,
  StageReviewPage: () => <StageReviewPage />,
  TemplatesPage: () => <TemplatesPage />,
  GuidancePage: () => <GuidancePage />,
  SavedAnswersPage: () => <SavedAnswersPage />,
  MappingPage: ({ id }) => <MappingPage id={decodeURIComponent(id ?? "")} />,
  TrdMatchPage: ({ id, params }) => <TrdMatchPage id={decodeURIComponent(id ?? "")} params={params} />,
};
