import { sameNameRaw, type Migration } from "./shared";

// 1.1.0 -> 1.2.0: verification records gain role, status, sameAsSource and selfVerification (all optional).
// The one fact that can be derived is selfVerification: a verification whose verifier has the same name as the
// entry's recorder was a self-verification. Nothing else is filled in; missing optional fields stay missing.
export const migration: Migration = {
  from: "1.1.0",
  to: "1.2.0",
  migrate: (raw) => {
    const next = structuredClone(raw) as Record<string, any>;
    next.schemaVersion = "1.2.0";
    const fixEntry = (e: any) => {
      const v = e?.verification;
      if (v && typeof v === "object" && v.selfVerification === undefined && typeof v.by === "string" && typeof e.recordedBy === "string" && sameNameRaw(v.by, e.recordedBy)) {
        v.selfVerification = true;
      }
    };
    const fixFields = (fields: any) => {
      if (fields && typeof fields === "object") for (const e of Object.values(fields)) fixEntry(e);
    };
    fixFields(next.scope);
    for (const side of ["source", "target"]) {
      const model = next.processes?.[side];
      fixFields(model?.site?.fields);
      for (const uo of Object.values<any>(model?.unitOperations ?? {})) {
        fixFields(uo?.fields);
        for (const coll of Object.values<any>(uo?.collections ?? {})) {
          for (const item of Object.values<any>(coll ?? {})) fixFields(item?.fields);
        }
      }
    }
    return next;
  },
};
