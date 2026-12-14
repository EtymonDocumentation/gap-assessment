import { buildTrdDocument, headingFollowOf, stampDocument, trdUnitModel, trdUnitsOf, type HeadingFollow as HeadingFollowOf, type TrdUnitInfo } from "@gap/engine";
import type { TrdDocument } from "@gap/process-model";
import { useEffect, useMemo, useState } from "react";
import { APP_VERSION } from "./lib";
import { useContent, useStore } from "./store";
import { useTemplates, type StoredTemplate } from "./templates-store";
import { useVersionStamp } from "./version-ui";

/** The cases of "does the interview follow a template's headings", for the templates of this app's library (the rule is in @gap/engine). */
export type HeadingFollow = HeadingFollowOf<StoredTemplate>;

/** Starts the library's load (it is a no-op when loaded) and says which of the cases the TRD is in. */
export function useHeadingFollow(d: TrdDocument): HeadingFollow {
  const items = useTemplates((s) => s.items);
  const ready = useTemplates((s) => s.ready);
  useEffect(() => {
    void useTemplates.getState().load();
  }, []);
  return headingFollowOf(d, items, ready);
}

/**
 * The pieces of this TRD that a template heading can hold: the same list the match screen offers, made from the same document, so an id placed
 * there is an id found here. Only worked out when `wanted` (the interview of a TRD that does not use a template's headings does no extra work).
 */
export function useTrdUnits(d: TrdDocument, wanted: boolean): TrdUnitInfo[] {
  const project = useStore((s) => s.project);
  const content = useContent();
  const versionStamp = useVersionStamp();
  const [generatedAt] = useState(() => new Date().toISOString());
  return useMemo(() => {
    if (!wanted || !project) return [];
    const doc = stampDocument(buildTrdDocument(project, d, { generatedAt, appVersion: APP_VERSION, catalogVersion: content.versions.catalog, omit: [], content }), versionStamp);
    return trdUnitsOf(trdUnitModel(doc, d));
  }, [wanted, project, d, content, generatedAt, versionStamp]);
}
