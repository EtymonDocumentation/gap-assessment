import { parseSavedAnswerSet, type SavedAnswerSet } from "@gap/process-model";
import { createLibraryStore } from "./library-store";
import * as api from "./server/api";

/**
 * Saved answer sets. Like the risk methods and company sampling tables they are not part of a project file: they are the author's own
 * answers, kept to offer to another project. Static build: this browser's IndexedDB. Server build: the author's account on the
 * server. Either way the author can also export a set as a file and import one (to move sets between browsers or people).
 */

/** The server's stamp on a set: when it was last saved there. Sets from before the stamp existed have none. */
const stampOf = (s: SavedAnswerSet): string | undefined => {
  const v = (s as unknown as Record<string, unknown>).updatedAt;
  return typeof v === "string" ? v : undefined;
};

export const newSetId =(): string => globalThis.crypto?.randomUUID?.() ?? `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

interface Extra {
  rename(id: string, name: string): Promise<void>;
  /** Reads a file's text. Returns the saved set, or a plain-language reason it was refused. */
  importText(text: string): Promise<{ set: SavedAnswerSet } | { error: string }>;
}

/** Newest first: the set the author just saved is the one they most likely want. */
const sorted = (items: SavedAnswerSet[]) => [...items].sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.name.localeCompare(b.name));

// Adds a set (a new id when the id is empty or taken) or replaces the one with that id.
export const useSavedAnswers = createLibraryStore<SavedAnswerSet, SavedAnswerSet, Extra>(
  {
    idb: { db: "gap-saved-answers", store: "sets" },
    api: { list: api.listSavedAnswers, put: api.putSavedAnswers, create: api.createSavedAnswers, remove: api.deleteSavedAnswers },
    words: { item: "set", items: "saved answers" },
    sort: sorted,
    stampOf,
    // A stored set that no longer reads (damaged, or from a newer tool) is left out of the list rather than breaking the page.
    read: (r) => {
      const p = parseSavedAnswerSet(r);
      return p.ok && p.set.id ? (p.set as SavedAnswerSet) : null;
    },
    // On the server every save stamps the set with `updatedAt`, and the next save sends the stamp it last saw, so a save made from an out-of-date
    // copy is refused instead of replacing a newer one (CR-10). `savedAt` stays the time the answers were saved: renaming does not change it.
    prepare: (incoming, _cur, { now, onServer }) => (onServer ? ({ ...incoming, updatedAt: now } as SavedAnswerSet) : incoming),
  },
  (_set, getState) => ({
    async rename(id, name) {
      const cur = getState().items.find((x) => x.id === id);
      if (!cur) return;
      await getState().save({ ...cur, name: name.trim() });
    },

    async importText(text) {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return { error: "This file is not a saved answer set. It could not be read as a tool file." };
      }
      const p = parseSavedAnswerSet(raw);
      if (!p.ok) return { error: p.message };
      // A new id every time: importing a file twice (or a file from another browser) must never overwrite a set already here.
      const saved = await getState().save({ ...p.set, id: newSetId() });
      return { set: saved };
    },
  }),
);
