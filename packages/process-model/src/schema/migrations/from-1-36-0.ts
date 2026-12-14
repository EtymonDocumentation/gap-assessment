import type { Migration } from "./shared";

// 1.36.0 -> 1.37.0: what the person chose for content a template's headings have no place for (`unplacedChoices` on a TRD and on the gap
// document). Optional and absent in every older project, so no data changes; only the version moves (no choice is made for anyone).
export const migration: Migration = {
  from: "1.36.0",
  to: "1.37.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.37.0" }),
};
