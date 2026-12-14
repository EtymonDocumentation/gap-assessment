import type { Migration } from "./shared";

// 1.37.0 -> 1.38.0: a file that holds ONE document (gap assessment, sampling plan, risk assessment, TRD or batch record) next to the
// whole-project file. The project itself is unchanged, so only the version moves; the single-document file has its own reader (engine).
export const migration: Migration = {
  from: "1.37.0",
  to: "1.38.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.38.0" }),
};
