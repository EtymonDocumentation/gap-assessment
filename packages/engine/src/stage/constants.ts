/** The program stages, their long and short names and meanings. Constants only. */
/** Lifecycle order: every list of stages (chooser, options, tables) runs from development to commercial. */
export const PROGRAM_STAGES = ["development", "clinical", "ppq", "commercial"] as const;
export type ProgramStage = (typeof PROGRAM_STAGES)[number];

/** Long form (lists, cover, chooser). Same wording as the catalog option set `programStage` (a test keeps the two in step). */
export const STAGE_LABEL: Readonly<Record<ProgramStage, string>> = {
  development: "Engineering / development runs",
  clinical: "Clinical batches (GMP, not process-validated)",
  ppq: "PPQ batches (process performance qualification)",
  commercial: "Commercial batches (process validated)",
};

/** Short form (the header chip, the Word page header). */
export const STAGE_SHORT: Readonly<Record<ProgramStage, string>> = {
  development: "Engineering",
  clinical: "Clinical",
  ppq: "PPQ",
  commercial: "Commercial",
};

/** One line on what each stage means, shown with the options of every chooser so a first-time user can pick without help. */
export const STAGE_MEANING: Readonly<Record<ProgramStage, string>> = {
  development: "Engineering or demonstration runs to learn the process. Not for GMP supply.",
  clinical: "GMP batches for clinical use. The process is not yet validated.",
  ppq: "Batches that prove the process works at the receiving site (process performance qualification).",
  commercial: "Batches for the market, made with a validated process.",
};
