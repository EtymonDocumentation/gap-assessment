import type { RiskMethodSnapshot } from "@gap/process-model";
import { createLibraryStore } from "./library-store";
import { nextHistory, snapshotOf, type MethodHistoryEntry } from "./risk-library";
import * as api from "./server/api";

/**
 * The risk method library. Like the company sampling tables it is not part of a project file: a method is a company document (its
 * scales, bands and matrix as the quality system defines them) reused across projects. Static build: this browser's IndexedDB.
 * Server build: the laptop server (module "risk"). An assessment that applies a method keeps a copy of its configuration and the
 * library entry's name and version, so editing the library later never changes an issued assessment silently.
 */

export { snapshotOf, type MethodHistoryEntry };

export interface StoredMethod extends RiskMethodSnapshot {
  createdAt: string;
  updatedAt: string;
  history: MethodHistoryEntry[];
}

const sorted = (items: StoredMethod[]) => [...items].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

export const newMethodId = (): string => globalThis.crypto?.randomUUID?.() ?? `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const useRiskMethods = createLibraryStore<StoredMethod, RiskMethodSnapshot>({
  idb: { db: "gap-risk-methods", store: "methods" },
  api: { list: api.listRiskMethods, put: api.putRiskMethod, create: api.createRiskMethod, remove: api.deleteRiskMethod },
  words: { item: "method", items: "risk methods" },
  sort: sorted,
  // Adds a method (new id when the id is empty or taken) or replaces one, keeping the old content in its history.
  prepare: (method, cur, { now }) => ({ ...snapshotOf(method), createdAt: cur?.createdAt ?? now, updatedAt: now, history: nextHistory(cur, now) }),
});
