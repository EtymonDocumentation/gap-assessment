import type { Migration } from "./shared";

// 1.3.0 -> 1.4.0: the program stage per side (site.programStage). It is an ordinary site entry, so the structure does not
// change. Older projects get no value: their stage stays "not established" until someone answers the stage question.
export const migration: Migration = {
  from: "1.3.0",
  to: "1.4.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.4.0" }),
};
