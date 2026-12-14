import { SYSTEM_ACTOR, type Migration } from "./shared";
import { categoryToType } from "../../sampling";

function migrateTo1120(raw: Record<string, unknown>, now: string): Record<string, unknown> {
  const next = structuredClone(raw) as Record<string, any>;
  next.schemaVersion = "1.12.0";
  const log: Record<string, unknown>[] = [];
  const plans: any[] = Array.isArray(next.sampling?.plans) ? next.sampling.plans : [];
  for (const plan of plans) {
    plan.parties = Array.isArray(plan.parties) ? plan.parties : [];
    plan.agencyRequests = Array.isArray(plan.agencyRequests) ? plan.agencyRequests : [];
    plan.subsections = Array.isArray(plan.subsections) ? plan.subsections : [];
    for (const p of Array.isArray(plan.points) ? plan.points : []) {
      if (!("category" in p) && !("categoryLabel" in p)) continue;
      const category = p.category;
      const type = typeof category === "string" ? categoryToType(category) : undefined;
      if (type) p.type = type;
      if (typeof p.categoryLabel === "string" && p.categoryLabel) p.typeLabel = p.categoryLabel;
      delete p.category;
      delete p.categoryLabel;
      if (!type) {
        log.push({
          at: now,
          by: SYSTEM_ACTOR,
          action: "migrate_sampling_type",
          path: `sampling.${plan.id}.${p.id}`,
          detail: "Study type not set (schema 1.12.0): the old category \"routine in-process / release\" covered two kinds of sample. Choose in-process control or release.",
          before: { category },
          after: {},
        });
      }
    }
  }
  next.changeLog = [...(Array.isArray(next.changeLog) ? next.changeLog : []), ...log];
  return next;
}

// 1.11.0 -> 1.12.0: sampling plan format 1.1.0. The study type replaces the coarse point category; plans gain parties,
// agency requests and custom subsections (all empty, which is what they had). A point of the old "routine in-process /
// release" category becomes a point with NO type (that category hid two different kinds of sample; picking one would be a
// guess) and the conversion is written to the change log so the open item has a trace.
export const migration: Migration = {
  from: "1.11.0",
  to: "1.12.0",
  migrate: (raw, now) => migrateTo1120(raw, now),
};
