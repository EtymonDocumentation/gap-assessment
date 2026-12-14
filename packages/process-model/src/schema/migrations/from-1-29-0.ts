import type { Migration } from "./shared";

// 1.29.0 -> 1.30.0: version history (Cascade 1.30). The project gets an empty history; nothing else changes. The START version (v1) is
// NOT made here: saving a version compresses the project, which is asynchronous, and a migration must be pure and synchronous. The
// project store makes v1 the first time it opens a project whose history is empty. Running it again changes nothing.
export const migration: Migration = {
  from: "1.29.0",
  to: "1.30.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.30.0", versionHistory: raw.versionHistory ?? { entries: [], reviews: [] } }),
};
