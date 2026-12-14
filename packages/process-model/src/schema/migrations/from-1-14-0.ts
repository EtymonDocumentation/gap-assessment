import type { Migration } from "./shared";

// 1.14.0 -> 1.15.0: technical requirements documents (project.trd.documents), TRD format 1.0.0. Older projects have none, which is
// what they always had: no TRD is invented and nothing else in the project changes.
export const migration: Migration = {
  from: "1.14.0",
  to: "1.15.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.15.0", trd: raw.trd ?? { documents: [] } }),
};
