import { trdWriteups } from "@gap/content";
import { effectiveWriteupLibrary } from "@gap/engine";
import type { TrdLibraryWriteup } from "@gap/process-model";
import { useEffect, useMemo } from "react";
import { createLibraryStore } from "./library-store";
import * as api from "./server/api";

/**
 * The TRD process-description write-ups the user has edited or added. The shipped ones (content/trd-writeups/writeups.yaml) are never
 * changed: an edit of a shipped write-up is stored here as the user's copy of the same id, one version higher, and wins in the list
 * the site offers. Like the other libraries it is not part of a project: static build = this browser's IndexedDB, server build = the
 * server (module "trd"). A TRD keeps its own copy of a write-up and the version it was made from, so editing here never changes a
 * TRD that is already written.
 */

export const useTrdWriteups = createLibraryStore<TrdLibraryWriteup>({
  idb: { db: "gap-trd-writeups", store: "writeups" },
  api: { list: api.listTrdWriteups, put: api.putTrdWriteup, remove: api.deleteTrdWriteup },
  words: { item: "write-up", items: "write-ups" },
});

/** The shipped write-ups with the user's edits and additions on top: the list every picker on the site uses. */
export function useTrdWriteupLibrary(): TrdLibraryWriteup[] {
  const items = useTrdWriteups((s) => s.items);
  const load = useTrdWriteups((s) => s.load);
  // Whoever shows the list also reads the user's copies, so an edited write-up is never replaced by the shipped one by mistake.
  useEffect(() => void load(), [load]);
  return useMemo(() => effectiveWriteupLibrary(trdWriteups, items), [items]);
}
