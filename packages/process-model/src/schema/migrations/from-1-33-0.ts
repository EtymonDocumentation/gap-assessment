import type { Migration } from "./shared";

// 1.33.0 -> 1.34.0: the Word template choice a TRD remembers (M15). The new part is optional and a TRD without it has not recorded a choice,
// so only the version moves (nothing is chosen for the user). Running it again changes nothing.
export const migration: Migration = {
  from: "1.33.0",
  to: "1.34.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.34.0" }),
};
