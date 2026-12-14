import type { Migration } from "./shared";

// 1.7.0 -> 1.8.0: tailoring (project.tailoring.excluded: topics switched off with a reason), two new unit operations
// (DS shipping to the fill site, bulk packaging) and the labelling location question (site.labellingLocation). The new
// unit operations and the location answer are ordinary entries that simply do not exist in an old file, so they stay
// unanswered and visible as open items. Nothing is excluded and no location is assumed: a default would hide the
// labelling questions without anyone having decided that.
export const migration: Migration = {
  from: "1.7.0",
  to: "1.8.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.8.0", tailoring: raw.tailoring ?? { excluded: [] } }),
};
