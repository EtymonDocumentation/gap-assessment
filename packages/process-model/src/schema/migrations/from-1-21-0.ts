import type { Migration } from "./shared";

// 1.21.0 -> 1.22.0: a library figure part may name a standard drawing ("drawing"), which a TRD's copy of the part keeps. The field is
// optional and absent in every older record, so no data changes; only the version moves and an older project opens unchanged.
export const migration: Migration = {
  from: "1.21.0",
  to: "1.22.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.22.0" }),
};
