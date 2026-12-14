import type { SubsectionLibraryItem } from "@gap/process-model";
import { createLibraryStore } from "./library-store";
import * as api from "./server/api";
import { SERVER_MODE } from "./server/mode";
import { remoteStorage } from "./server/session-store";
import { moduleAllowedNow } from "./module-access";

/**
 * The Plan subsections library: reusable text blocks (a sample-handling paragraph, a deviation note) that a plan can copy in.
 * Like the sampling tables library it is not part of a project file. Static build: this browser's IndexedDB. Server build: the
 * laptop server (module "sampling"). A plan that copies an item keeps its own text and the item's version, so editing the library
 * later never changes an issued plan silently; the plan shows a note when the library item has moved on.
 */

export interface LibraryHistoryEntry {
  at: string;
  action: "created" | "edited";
  /** What the item said before this edit (kept, never overwritten). Absent for "created". */
  before?: SubsectionLibraryItem;
}

export interface StoredSubsection extends SubsectionLibraryItem {
  createdAt: string;
  updatedAt: string;
  history: LibraryHistoryEntry[];
}

const sorted = (items: StoredSubsection[]) => [...items].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

export const newLibraryId = (): string => globalThis.crypto?.randomUUID?.() ?? `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** An item without the library's bookkeeping, the form a plan copies from. */
export function itemOf(t: SubsectionLibraryItem): SubsectionLibraryItem {
  return {
    id: t.id,
    name: t.name,
    version: t.version,
    ...(t.owner ? { owner: t.owner } : {}),
    blocks: structuredClone(t.blocks),
    ...(t.suggestedPlacement ? { suggestedPlacement: t.suggestedPlacement } : {}),
    ...(t.note ? { note: t.note } : {}),
  };
}

interface Extra {
  /** Adds the given items that are not in the library yet (the demo does this). Never overwrites, never raises an error to the page. */
  ensure(items: SubsectionLibraryItem[]): Promise<void>;
}

// Adds an item (new id when the id is empty or taken) or replaces one, keeping the old content in its history.
export const useSubsectionLibrary = createLibraryStore<StoredSubsection, SubsectionLibraryItem, Extra>(
  {
    idb: { db: "gap-plan-subsections", store: "items" },
    api: { list: api.listSubsections, put: api.putSubsection, create: api.createSubsection, remove: api.deleteSubsection },
    words: { item: "subsection", items: "subsection library" },
    saveEnding: ".",
    sort: sorted,
    prepare: (item, cur, { now }) => {
      const history: LibraryHistoryEntry[] = cur ? [...cur.history, { at: now, action: "edited", before: itemOf(cur) }] : [{ at: now, action: "created" }];
      return { ...itemOf(item), createdAt: cur?.createdAt ?? now, updatedAt: now, history };
    },
  },
  (_set, getState) => ({
    async ensure(items) {
      if (SERVER_MODE && !(remoteStorage() && moduleAllowedNow("sampling"))) return;
      try {
        await getState().load();
        for (const t of items) if (!getState().items.some((x) => x.id === t.id)) await getState().save(t);
      } catch {
        /* the library stays as it was; the Plan subsections page shows any storage problem */
      }
    },
  }),
);
