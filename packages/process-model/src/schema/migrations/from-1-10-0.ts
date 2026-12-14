import type { Migration } from "./shared";

// 1.10.0 -> 1.11.0: PPQ sampling plans (project.sampling.plans). Older projects have none, which is what they always had.
export const migration: Migration = {
  from: "1.10.0",
  to: "1.11.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.11.0", sampling: raw.sampling ?? { plans: [] } }),
};
