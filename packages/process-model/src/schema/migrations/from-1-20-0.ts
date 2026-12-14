import type { Migration } from "./shared";

// 1.20.0 -> 1.21.0: the TRD export is split in two. The short standard TRD keeps the export kinds trd-docx and trd-html; the evidence
// record (for audit and inspection, not for approval) is recorded as trd-evidence-docx and trd-evidence-html. The new kinds only add
// values to the export history, so no data changes; only the version moves and an older project opens unchanged.
export const migration: Migration = {
  from: "1.20.0",
  to: "1.21.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.21.0" }),
};
