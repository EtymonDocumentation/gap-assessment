import { excipientLibraryRecordSchema, type ExcipientLibraryRecord } from "@gap/process-model";
import { createStore, del, set, values } from "idb-keyval";
import { useEffect } from "react";
import { createLibraryStore } from "./library-store";
import * as api from "./server/api";
import { SERVER_MODE } from "./server/mode";
import { remoteStorage } from "./server/session-store";

/**
 * The account's saved excipients (the excipient library). Like the other libraries it is not part of a project: static build = this
 * browser's IndexedDB, server build = the server (module "excipient"). A project keeps its own copy of everything it takes from here, so
 * editing or removing a saved excipient never changes a project.
 *
 * Removing one needs a reason. On the server the reason goes to the audit log; in the browser it is kept in a small list of removals in
 * the same browser, so a removal never leaves without a trace.
 */

const db = createStore("gap-excipient-library", "records");
const logDb = createStore("gap-excipient-library-log", "removed");
const onServer = () => SERVER_MODE && remoteStorage();

export interface RemovedRecord {
  id: string;
  name: string;
  version: number;
  reason: string;
  at: string;
}

interface Extra {
  removed: RemovedRecord[];
  /** Removes the record; the reason is kept. */
  remove(item: ExcipientLibraryRecord, reason: string): Promise<void>;
}

export const useExcipientLibrary = createLibraryStore<ExcipientLibraryRecord, ExcipientLibraryRecord, Extra>(
  {
    idb: { db: "gap-excipient-library", store: "records" },
    api: { list: api.listExcipientLibrary, put: api.putExcipientRecord },
    words: { item: "saved excipient", items: "saved excipients" },
    // A record that does not read back (an older or damaged copy) is left out of the list rather than stopping the page.
    read: (r) => {
      const ok = excipientLibraryRecordSchema.safeParse(r);
      return ok.success ? ok.data : null;
    },
    sort: (items) => [...items].sort((a, b) => a.name.localeCompare(b.name)),
    loadExtra: async (onServer) => ({ removed: onServer ? [] : (await values<RemovedRecord>(logDb)).sort((a, b) => b.at.localeCompare(a.at)) }),
    resetExtra: { removed: [] },
  },
  (setState, getState) => ({
    removed: [],

    async remove(item, reason) {
      try {
        if (onServer()) await api.deleteExcipientRecord(item.id, reason);
        else {
          const entry: RemovedRecord = { id: item.id, name: item.name, version: item.version, reason, at: new Date().toISOString() };
          await set(`${entry.at}|${item.id}`, entry, logDb);
          await del(item.id, db);
          setState({ removed: [entry, ...getState().removed] });
        }
        setState({ items: getState().items.filter((x) => x.id !== item.id), error: null });
      } catch (e) {
        setState({ error: `The saved excipient could not be removed: ${(e as Error).message}` });
        throw e;
      }
    },
  }),
);

/** The saved excipients, loaded when a page first asks. */
export function useExcipientRecords(): { items: ExcipientLibraryRecord[]; ready: boolean } {
  const items = useExcipientLibrary((s) => s.items);
  const ready = useExcipientLibrary((s) => s.ready);
  const load = useExcipientLibrary((s) => s.load);
  useEffect(() => void load(), [load]);
  return { items, ready };
}

