import type { Migration } from "./shared";

// 1.38.0 -> 1.39.0: the excipient assessment can be exported and imported on its own (a single-document file with docType "excipient").
// The project itself is unchanged, so only the version moves. A single-document file of 1.38.0 (the five older kinds) is still read as it
// was (engine FIRST_DOCUMENT_FILE_VERSION); an older Cascade refuses a 1.39.0 file as "newer", which is the right answer for it.
export const migration: Migration = {
  from: "1.38.0",
  to: "1.39.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.39.0" }),
};
