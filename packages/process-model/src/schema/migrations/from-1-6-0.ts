import type { Migration } from "./shared";

// 1.6.0 -> 1.7.0: TBD entries (status "tbd" with entry.tbd), optional citation locations (entry.sourceLocations),
// tbdCount on revisions and exports, and the interview's "Answering from" bar. All of it is optional, so the structure of
// an old file does not change and nothing is invented: old citations have no location, and an old "unknown" entry stays
// "unknown" until schema 1.9.0 (it was never a TBD, because nobody named an owner or a due date for it).
export const migration: Migration = {
  from: "1.6.0",
  to: "1.7.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.7.0" }),
};
