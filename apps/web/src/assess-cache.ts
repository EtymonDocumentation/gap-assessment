import { assess, type Assessment } from "@gap/engine";
import type { ContentBundle } from "@gap/engine";
import type { Project } from "@gap/process-model";

/**
 * The gap assessment of a project, worked out once per (project, content bundle) however many components ask. Every page, the chain strip
 * and the chain bar each used to run the full `assess` on their own (18 call sites). This is safe because the project is immutable: every
 * edit makes a new project object (the engine returns copies, the store swaps the whole project), so an edited project is a different
 * WeakMap key and gets a fresh result, and a stale answer cannot be returned for changed data. The WeakMaps let a replaced project and its
 * results be garbage collected, so the cache cannot grow. A project is never mutated in place; if one ever were, this would be the place
 * that goes wrong, which is why the unit test edits through the engine.
 */
const cache = new WeakMap<Project, WeakMap<ContentBundle, Assessment>>();

export function assessCached(bundle: ContentBundle, project: Project): Assessment {
  let byBundle = cache.get(project);
  if (!byBundle) {
    byBundle = new WeakMap();
    cache.set(project, byBundle);
  }
  let result = byBundle.get(bundle);
  if (!result) {
    result = assess(bundle, project);
    byBundle.set(bundle, result);
  }
  return result;
}
