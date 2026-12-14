import type { Migration } from "./shared";

// 1.0.0 -> 1.1.0: custom unit operations and items. Older projects have none.
export const migration: Migration = {
  from: "1.0.0",
  to: "1.1.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.1.0", custom: raw.custom ?? { unitOperations: [], items: [] } }),
};
