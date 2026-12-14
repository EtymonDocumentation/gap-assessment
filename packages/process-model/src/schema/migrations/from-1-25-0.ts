import type { Migration } from "./shared";

// 1.25.0 -> 1.26.0: an answer record may say it was applied from a saved answer set (name and date saved). Optional and absent in every
// older record, so no data changes; only the version moves.
export const migration: Migration = {
  from: "1.25.0",
  to: "1.26.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.26.0" }),
};
