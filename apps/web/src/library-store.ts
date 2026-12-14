import { createStore, del, set, values } from "idb-keyval";
import { create } from "zustand";
import { isConflict } from "./server/api";
import { SERVER_MODE } from "./server/mode";
import { afterSessionEnds, remoteStorage } from "./server/session-store";

/**
 * Factory for the per-account library stores (saved write-ups, blocks, excipients, risk methods, sampling tables, subsections, saved
 * answer sets). Each one used to repeat the same ~100 lines: load, save, remove, the "from the server" / "from this browser" error
 * wording, the reset when the session ends. A library now says only what is different: where it lives (IndexedDB names, API calls), how
 * its words read, and an optional step that prepares an item before it is saved (history, timestamps).
 *
 * Static build = this browser's IndexedDB, server build = the server. Libraries whose server ids are made by the server pass `api.create`;
 * their saves then carry the "last seen" stamp and a refused (stale) save reloads the list (CR-10).
 *
 * Deliberately NOT built with this: the template library (templates hold binary files and versions), expected studies (one document, not
 * a list of items) and My files (uploads). Each of those differs in more than a name, so a flag per difference would cost more than
 * their duplication saves.
 */

export interface LibraryState<T extends { id: string }, In = T, How = undefined> {
  items: T[];
  ready: boolean;
  error: string | null;
  load(): Promise<void>;
  /** Adds the item or replaces the one with that id; answers with what was stored. */
  /** `how` is a library-specific note for `prepare` (the sampling tables say whether a save is a creation, an edit or an import). */
  save(item: In, how?: How): Promise<T>;
  remove(id: string): Promise<void>;
}

export interface LibraryConfig<T extends { id: string }, In = T, How = undefined> {
  /** IndexedDB database and object store names for the static build. */
  idb: { db: string; store: string };
  api: {
    list(): Promise<unknown[]>;
    /** Adds or replaces. `baseUpdatedAt` is the stamp the browser last saw (only sent by libraries with `create`). */
    put(id: string, item: T, baseUpdatedAt?: string): Promise<unknown>;
    /** Present when the server makes the ids; answers with the id it chose. */
    create?(item: T): Promise<{ id: string }>;
    /** Omit when the store brings its own `remove` (the excipient library needs a reason). */
    remove?(id: string): Promise<void>;
  };
  /** The words in the error messages: "The <items> could not be read ...", "The <item> could not be saved ...". */
  words: { item: string; items: string };
  /** Text added after the "could not be saved" message (a hint what to do instead). */
  saveEnding?: string;
  /** Turns what is stored into an item, or null to leave it out of the list (an older or damaged copy). Default: use as stored. */
  read?(raw: unknown): T | null;
  sort?(items: T[]): T[];
  /** Makes the item to store from what the page gave (history, timestamps). Default: the item as given. */
  prepare?(incoming: In, current: T | undefined, ctx: { now: string; onServer: boolean; how?: How }): T;
  /** The stamp the server compares on a replace. Default: `updatedAt`. */
  stampOf?(item: T): string | undefined;
  /** Extra state read together with the list (the excipient library's removal log), and what it resets to when the session ends. */
  loadExtra?(onServer: boolean): Promise<Partial<object>>;
  resetExtra?: object;
}

/** What the shared code may set: its own members, plus whatever a library added (read through `loadExtra`). */
type Setter<S> = (partial: Partial<S> & Record<string, unknown>) => void;

const onServer = () => SERVER_MODE && remoteStorage();

/**
 * `extend` adds the library's own state and actions (rename, ensure, a removal log). Anything it returns replaces the shared member of the
 * same name, so a library with a different `remove` just supplies its own.
 */
export function createLibraryStore<T extends { id: string }, In = T, X extends object = object, How = undefined>(
  cfg: LibraryConfig<T, In, How>,
  extend?: (set: Setter<Omit<LibraryState<T, In, How>, keyof X> & X>, get: () => Omit<LibraryState<T, In, How>, keyof X> & X) => X,
) {
  type S = Omit<LibraryState<T, In, How>, keyof X> & X;
  const db = createStore(cfg.idb.db, cfg.idb.store);
  const sort = cfg.sort ?? ((items: T[]) => items);
  const stampOf = cfg.stampOf ?? ((item: T) => (item as unknown as { updatedAt?: string }).updatedAt);

  const useStore = /* @__PURE__ */ create<S>((setState, getState) => {
    const set_ = setState as unknown as Setter<LibraryState<T, In, How>>;
    const get = getState as unknown as () => LibraryState<T, In, How>;
    const core: LibraryState<T, In, How> = {
      items: [],
      ready: false,
      error: null,

      async load() {
        if (get().ready) return;
        try {
          const raw = onServer() ? await cfg.api.list() : await values<unknown>(db);
          const items = cfg.read ? raw.flatMap((r) => cfg.read!(r) ?? []) : (raw as T[]);
          const extra = (await cfg.loadExtra?.(onServer())) ?? {};
          set_({ ...extra, items: sort(items), ready: true, error: null });
        } catch (e) {
          set_({ ready: true, error: `The ${cfg.words.items} could not be read ${onServer() ? "from the server" : "from this browser"}: ${(e as Error).message}` });
        }
      },

      async save(incoming, how) {
        const cur = get().items.find((x) => x.id === (incoming as unknown as T).id);
        const next = cfg.prepare ? cfg.prepare(incoming, cur, { now: new Date().toISOString(), onServer: onServer(), how }) : (incoming as unknown as T);
        try {
          let saved = next;
          if (onServer()) {
            if (!cfg.api.create) await cfg.api.put(next.id, next);
            // The server refuses the save when the item was changed since this browser read it (CR-10): the stamp is what it compares.
            else if (cur) await cfg.api.put(next.id, next, stampOf(cur));
            else saved = { ...next, id: (await cfg.api.create(next)).id };
          } else await set(next.id, next, db);
          set_({ items: sort([...get().items.filter((x) => x.id !== cur?.id && x.id !== saved.id), saved]), error: null });
          return saved;
        } catch (e) {
          if (cfg.api.create && isConflict(e)) {
            // Show the newer version that is on the server; the person's change is not applied.
            set_({ ready: false });
            await get().load();
            set_({ error: `This ${cfg.words.item} was changed on another computer, so your change was not saved. The list now shows the newer version. Make your change again if you still want it.` });
            throw e;
          }
          set_({ error: `The ${cfg.words.item} could not be saved ${onServer() ? "on the server" : "in this browser"}: ${(e as Error).message}${cfg.saveEnding ?? ""}` });
          throw e;
        }
      },

      async remove(id) {
        try {
          if (onServer()) {
            if (!cfg.api.remove) throw new Error("This library has no plain remove.");
            await cfg.api.remove(id);
          } else await del(id, db);
          set_({ items: get().items.filter((x) => x.id !== id), error: null });
        } catch (e) {
          set_({ error: `The ${cfg.words.item} could not be removed: ${(e as Error).message}` });
          throw e;
        }
      },
    };
    return { ...core, ...extend?.(set_ as unknown as Setter<S>, get as unknown as () => S) } as unknown as S;
  });

  if (SERVER_MODE) afterSessionEnds(() => useStore.setState({ items: [], ready: false, error: null, ...cfg.resetExtra } as unknown as Partial<S>));
  return useStore;
}
