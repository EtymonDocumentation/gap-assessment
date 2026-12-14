import type { Migration } from "./shared";

// 1.26.0 -> 1.27.0: sampling plan format 1.6.0. A sampling point may say how the sample is physically taken (`method`) and a plan may switch
// on the optional "ask how each sample is taken" practice. Both are optional and absent in every older plan, so no data changes; only the
// version moves.
export const migration: Migration = {
  from: "1.26.0",
  to: "1.27.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.27.0" }),
};
