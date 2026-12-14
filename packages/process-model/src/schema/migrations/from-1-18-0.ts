import type { Migration } from "./shared";

// 1.18.0 -> 1.19.0: TRD format 1.1.0. A TRD may carry write-ups (process descriptions per step and TRD-level prose). All of it is
// optional and absent from every stored TRD, which is exactly what they were, so no data changes; only the version moves. An old
// TRD exports as it always did and never gains text on its own.
export const migration: Migration = {
  from: "1.18.0",
  to: "1.19.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.19.0" }),
};
