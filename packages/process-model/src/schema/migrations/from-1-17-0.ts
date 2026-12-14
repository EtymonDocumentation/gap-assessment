import type { Migration } from "./shared";

// 1.17.0 -> 1.18.0: master batch records (project.mbr.records), MBR format 1.0.0. Older projects have none, which is what they
// always had: no batch record is invented and nothing else in the project changes.
export const migration: Migration = {
  from: "1.17.0",
  to: "1.18.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.18.0", mbr: raw.mbr ?? { records: [] } }),
};
