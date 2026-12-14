import type { Migration } from "./shared";

// 1.30.0 -> 1.31.0: excipient assessments (M13) and the document id on export records. The project gets an empty excipients part; an
// export record keeps no documentId (it is optional and means "compare with the previous download of its kind", as before). Nothing else
// changes, so only the version moves and the new part is added. Running it again changes nothing.
export const migration: Migration = {
  from: "1.30.0",
  to: "1.31.0",
  migrate: (raw) => ({ ...raw, schemaVersion: "1.31.0", excipients: raw.excipients ?? { assessments: [] } }),
};
