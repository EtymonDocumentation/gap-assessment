import type { Migration } from "./shared";

// 1.32.0 -> 1.33.0: the optional facility areas of the interview maps (M14). The new part is optional and a project without it has no
// areas, so only the version moves (nothing is filled in for the user). Running it again changes nothing.
export const migration: Migration = {
  from: "1.32.0",
  to: "1.33.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.33.0" }),
};
