import type { Migration } from "./shared";

// 1.4.0 -> 1.5.0: gap notes (GapOverlay.notes, optional, already part of the overlay) and the optional-section choice
// (document.omittedSections). Older projects have no notes and omit nothing: the document includes everything.
export const migration: Migration = {
  from: "1.4.0",
  to: "1.5.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.5.0" }),
};
