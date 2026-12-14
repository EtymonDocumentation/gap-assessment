import { mbrLibrary } from "@gap/content";
import { effectiveLibrary } from "@gap/engine";
import type { MbrLibraryBlock } from "@gap/process-model";
import { useMemo } from "react";
import { createLibraryStore } from "./library-store";
import * as api from "./server/api";

/**
 * The batch-record step blocks the user has edited or added. The shipped blocks (content/mbr/blocks.yaml) are never changed: an edit
 * of a shipped block is stored here as the user's copy of the same id, one version higher, and wins in the list the site offers.
 * Like the other libraries it is not part of a project: static build = this browser's IndexedDB, server build = the server (module "mbr").
 * A batch record keeps its own copy of a block and the version it was made from, so editing here never changes an issued record.
 */

export const useMbrBlocks = createLibraryStore<MbrLibraryBlock>({
  idb: { db: "gap-mbr-blocks", store: "blocks" },
  api: { list: api.listMbrBlocks, put: api.putMbrBlock, remove: api.deleteMbrBlock },
  // The list reads "The ready-made steps could not be read ..."; one entry is a "block".
  words: { item: "block", items: "ready-made steps" },
});

/** The shipped blocks with the user's edits and additions on top: the list every picker on the site uses. */
export function useMbrLibrary(): MbrLibraryBlock[] {
  const items = useMbrBlocks((s) => s.items);
  return useMemo(() => effectiveLibrary(mbrLibrary, items), [items]);
}
