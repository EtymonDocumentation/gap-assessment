import { SYSTEM_ACTOR, type Migration } from "./shared";

function migrateTo1100(raw: Record<string, unknown>, now: string): Record<string, unknown> {
  const next = structuredClone(raw) as Record<string, any>;
  next.schemaVersion = "1.10.0";
  next.stepScope = next.stepScope ?? { excluded: [] };
  const doc = (next.document ??= { exports: [] });
  const revisions: unknown[] = Array.isArray(doc.revisions) ? doc.revisions : [];
  const comments: unknown[] = Array.isArray(doc.comments) ? doc.comments : [];
  delete doc.revisions;
  delete doc.comments;
  if (!Array.isArray(doc.exports)) doc.exports = [];
  if (revisions.length || comments.length) {
    doc.archivedReview = { archivedAt: now, revisions, comments };
    // The conversion is a change to the file, so it is written to the change log (a file update never changes records silently).
    next.changeLog = [
      ...(Array.isArray(next.changeLog) ? next.changeLog : []),
      {
        at: now,
        by: SYSTEM_ACTOR,
        action: "archive_review",
        path: "document.archivedReview",
        detail: `${revisions.length} revision${revisions.length === 1 ? "" : "s"} and ${comments.length} reviewer comment${comments.length === 1 ? "" : "s"} archived (schema 1.10.0): kept in the file, no longer shown`,
      },
    ];
  }
  return next;
}

// 1.9.0 -> 1.10.0: the scope step (project.stepScope: process steps left out, with an optional reason) and the end of the
// review workflow. Nothing is excluded after the update, which is exactly how the project behaved before. Revisions and
// reviewer comments are moved, untouched, into document.archivedReview (see migrateTo1100): formal review happens in the
// company's document system, so the tool stops showing and editing them, but a record is never destroyed.
export const migration: Migration = {
  from: "1.9.0",
  to: "1.10.0",
  migrate: (raw, now) => migrateTo1100(raw, now),
};
