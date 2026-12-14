import type { Migration } from "./shared";

// 1.2.0 -> 1.3.0: revision history, reviewer comments and export records. Older projects have none.
export const migration: Migration = {
  from: "1.2.0",
  to: "1.3.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.3.0", document: raw.document ?? { revisions: [], comments: [], exports: [] } }),
};
