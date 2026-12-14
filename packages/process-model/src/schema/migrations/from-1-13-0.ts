import type { Migration } from "./shared";

// 1.13.0 -> 1.14.0: risk assessments (project.risk.assessments), risk format 1.0.0. Older projects have none, which is what they
// always had: no assessment is invented and nothing in the project changes.
export const migration: Migration = {
  from: "1.13.0",
  to: "1.14.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.14.0", risk: raw.risk ?? { assessments: [] } }),
};
