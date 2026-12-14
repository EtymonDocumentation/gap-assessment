import { SYSTEM_ACTOR, type Migration } from "./shared";

function migrateTo190(raw: Record<string, unknown>, now: string): Record<string, unknown> {
  const next = structuredClone(raw) as Record<string, any>;
  next.schemaVersion = "1.9.0";
  const log: Record<string, unknown>[] = [];
  const convert = (fields: any) => {
    if (!fields || typeof fields !== "object") return;
    for (const e of Object.values<any>(fields)) {
      if (!e || typeof e !== "object") continue;
      // A verification can only name the status it verified; unknown entries could not be verified, but a stray record is mapped too.
      if (e.verification?.status === "unknown") e.verification.status = "tbd";
      if (e.status !== "unknown") continue;
      const snapshot = (status: string, tbd?: object) => ({ status, ...(e.sameAsSource ? { sameAsSource: true } : {}), ...(tbd ? { tbd } : {}) });
      e.status = "tbd";
      e.tbd = {};
      log.push({
        at: now,
        by: SYSTEM_ACTOR,
        action: "migrate_status",
        path: e.path,
        detail: "Unknown converted to TBD (schema 1.9.0, no change in meaning)",
        before: snapshot("unknown"),
        after: snapshot("tbd", {}),
      });
    }
  };
  convert(next.scope);
  for (const side of ["source", "target"]) {
    const model = next.processes?.[side];
    convert(model?.site?.fields);
    for (const uo of Object.values<any>(model?.unitOperations ?? {})) {
      convert(uo?.fields);
      for (const coll of Object.values<any>(uo?.collections ?? {})) {
        for (const item of Object.values<any>(coll ?? {})) convert(item?.fields);
      }
    }
  }
  // The old records stay as they were written (they keep saying "Unknown"); the conversions are appended after them.
  next.changeLog = [...(Array.isArray(next.changeLog) ? next.changeLog : []), ...log];
  return next;
}

// 1.8.0 -> 1.9.0: "Unknown (to be confirmed)" is retired and merged into TBD. A TBD with no details already behaved
// exactly like Unknown (an open information item, no gap invented, cannot be verified), so nothing is lost and the
// product owner asked for one not-known answer. Every unknown entry becomes a TBD with empty details; nothing is invented
// (no owner, no due date, no guess). Each conversion is written to the change log (GMP: a status change is never silent).
export const migration: Migration = {
  from: "1.8.0",
  to: "1.9.0",
  migrate: (raw, now) => migrateTo190(raw, now),
};
