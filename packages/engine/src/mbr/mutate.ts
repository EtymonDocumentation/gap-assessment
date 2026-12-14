/** Runs one logged edit on a copy of the project (part of mbr.ts, split by topic; mbr.ts re-exports the public names). */
import { type Actor, type MbrRecord, type Project } from "@gap/process-model";
import { type Ev, log, recOf, assertValid, type IdIssuer, issuerFor } from "./core";
import { keepSplitValid } from "./split-state";

/** Runs one edit on a copy of the project; an edit that returns nothing leaves the project as it was. */
export function mutate(project: Project, recordId: string, actor: Actor, fn: (rec: MbrRecord, ids: IdIssuer) => Ev | undefined): Project {
  const next = structuredClone(project);
  const rec = recOf(next, recordId);
  const ev = fn(rec, issuerFor(next, rec, recordId));
  if (!ev) return project;
  const note = keepSplitValid(rec);
  if (note) ev.detail = `${ev.detail} (${note})`;
  rec.updatedAt = actor.at;
  assertValid(rec);
  log(next, actor, ev);
  return next;
}

