import type { Entry } from "./entry";
import type { Source } from "./source";
import type { ProcessModel } from "./model";
import type { AnswerRecord, GapOverlay, ChangeEvent, SectionConfirmation, AnsweringFrom } from "./answers";
import type { CustomDefinitions } from "./custom";
import type { DocumentState, Tailoring, StepScope } from "./document";
import type { VersionHistory } from "./versions";
import type { SamplingState } from "../sampling";
import type { RiskState } from "../risk";
import type { TrdState } from "../trd";
import type { MbrState } from "../mbr";
import type { ExcipientState } from "../excipient";
import type { FacilityState } from "../facility";

/** Why the project stage is marked for a check (see Project.meta.stageCheck). */
export type StageCheck = "commercial-before-ppq" | "trd-differed";

export interface Project {
  schemaVersion: string;
  meta: {
    id: string;
    title: string;
    createdAt: string;
    createdBy: string;
    /** True for the bundled fictional demonstration project. */
    demo?: boolean;
    /**
     * Set by the 1.29.0 update when the project stage may not be what the team meant (schema 1.29.0). It is shown as a dot on the
     * stage chip, a notice on Home and an open item in every document, until the stage is set again through any editor.
     *  - "commercial-before-ppq": the stage was saved as Commercial before PPQ could be chosen. Nothing was re-mapped.
     *  - "trd-differed": the old TRD form held a stage that differed from the project's own answer; the project's answer was kept.
     */
    stageCheck?: StageCheck;
  };
  /** Versions of the content (catalog, questions, rules, templates) the project was built with. */
  contentRefs: { catalog: string; questions: string; rules: string; templates: string };
  settings: { entrySequence: "paired" | "sequential" };
  interview: {
    responder?: { name: string; role?: string };
    confirmations: SectionConfirmation[];
    /** The "Answering from" bar of the interview (added in schema 1.7.0). Kept in the project so it survives a reload. */
    answeringFrom?: AnsweringFrom;
  };
  /** Shared scoping answers (not compared). */
  scope: Record<string, Entry>;
  processes: { source: ProcessModel; target: ProcessModel };
  /** User-defined unit operations and items. Values recorded against them live in `processes` like any other entry. */
  custom: CustomDefinitions;
  /** Topics switched off for this project (schema 1.8.0). Default and migration: nothing excluded. */
  tailoring: Tailoring;
  /** Process steps left out of the assessment (schema 1.10.0). Default and migration: nothing left out. */
  stepScope: StepScope;
  /** PPQ sampling plans (schema 1.11.0; plan format 1.1.0 since schema 1.12.0, 1.2.0 since schema 1.13.0). Default and migration: none. */
  sampling: SamplingState;
  /** Risk assessments (schema 1.14.0; risk format 1.0.0). Default and migration: none. */
  risk: RiskState;
  /** Technical requirements documents (schema 1.15.0; TRD format 1.0.0). Default and migration: none. */
  trd: TrdState;
  /** Master batch records (schema 1.18.0; MBR format 1.0.0). Default and migration: none. */
  mbr: MbrState;
  /** Export records and the optional-section choice for the generated document. */
  document: DocumentState;
  sources: Source[];
  answers: AnswerRecord[];
  gapOverlays: GapOverlay[];
  changeLog: ChangeEvent[];
  /**
   * Saved versions of the project and the stage reviews (schema 1.30.0). Optional: a project from before 1.30.0 gets an empty one when it is
   * opened. The history lives INSIDE the project record on purpose: it then travels with every existing path (export, import, copy, server
   * save, conflict check, offline cache) and cannot drift from the project it describes.
   */
  versionHistory?: VersionHistory;
  /**
   * Excipient assessments (schema 1.31.0; excipient format 1.0.0). Optional: a project from before 1.31.0 gets { assessments: [] } when it is opened.
   * Everything about an excipient, including its links to the other modules, is kept here, so no other format changed.
   */
  excipients?: ExcipientState;
  /** Facility areas for the interview maps (schema 1.33.0). Optional; absent means none. */
  facility?: FacilityState;
}
