/**
 * Architecture guardrails (refactor plan step 1). They lock in the layering that exists today so the later steps
 * (registries, folders by domain) cannot quietly weaken it:
 *   1. Layer edges: a workspace may import only the workspaces listed in ALLOWED_EDGES (all arrows point down).
 *   2. Public entry points only: no deep `@gap/x/src/...` imports; a sub-path must be listed in the package's `exports`.
 *   3. No relative import that leaves its own workspace (use the package name, so the `exports` map is the contract).
 *   4. Manifests tell the truth: every @gap/* package a workspace imports is declared in its package.json and every
 *      declared one is imported.
 *   5. Cycles: file-level import cycles may not grow. KNOWN_CYCLES is the baseline; when a refactor step removes a
 *      cycle, delete it from the list (the test says so). A new cycle fails the test.
 * Test files and e2e specs are not scanned (they may reach into other packages for fixtures, see the review, C1).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  WORKSPACES,
  cycles,
  importsOf,
  rel,
  resolveRelative,
  sourceFiles,
  workspaceOf,
  type Workspace,
} from "../test-support/import-graph";

/**
 * Layers, bottom to top: process-model < risk, sampling < engine < docx, renderers, content < web; server < process-model.
 * Value = the workspaces it may import (by id). Siblings in one layer (docx, renderers, content) do not import each other.
 */
const ALLOWED_EDGES: Record<string, string[]> = {
  "process-model": [],
  risk: ["process-model"],
  sampling: ["process-model"],
  engine: ["process-model", "risk", "sampling"],
  docx: ["engine", "process-model", "sampling"],
  renderers: ["engine"],
  content: ["engine", "process-model"],
  web: ["content", "docx", "engine", "process-model", "renderers", "risk", "sampling"],
  server: ["process-model"],
};

/** Baseline: the 7 file-level import cycles found by the architecture review (C2). Remove an entry when its cycle is gone. */
const KNOWN_CYCLES: string[][] = [
  [
    "apps/server/src/app.ts",
    "apps/server/src/http.ts",
    "apps/server/src/limits.ts",
    "apps/server/src/routes/auth.ts",
    "apps/server/src/routes/excipient-library.ts",
    "apps/server/src/routes/expected-studies.ts",
    "apps/server/src/routes/files.ts",
    "apps/server/src/routes/library.ts",
    "apps/server/src/routes/mbr-blocks.ts",
    "apps/server/src/routes/myfiles.ts",
    "apps/server/src/routes/projects.ts",
    "apps/server/src/routes/risk-methods.ts",
    "apps/server/src/routes/sampling-tables.ts",
    "apps/server/src/routes/saved-answers.ts",
    "apps/server/src/routes/subsections.ts",
    "apps/server/src/routes/templates.ts",
    "apps/server/src/routes/trd-writeups.ts",
    "apps/server/src/routes/util.ts",
  ],
  [
    "apps/web/src/server/api.ts",
    "apps/web/src/server/session-store.ts",
    "apps/web/src/templates-store.ts",
  ],
  [
    "packages/engine/src/content.ts",
    "packages/engine/src/stage-chain.ts",
    "packages/engine/src/stage.ts",
  ],
  [
    "packages/engine/src/csv.ts",
    "packages/engine/src/validation.ts",
  ],
  [
    "packages/engine/src/document.ts",
    "packages/engine/src/excipient-gap-section.ts",
    "packages/engine/src/review.ts",
    "packages/engine/src/version-stamp.ts",
  ],
  [
    "packages/engine/src/mbr-values.ts",
    "packages/engine/src/trd-heading-match.ts",
    "packages/engine/src/trd-heading-plan.ts",
    "packages/engine/src/trd-units.ts",
    "packages/engine/src/trd-writeup-document.ts",
    "packages/engine/src/trd-writeup.ts",
    "packages/engine/src/trd.ts",
  ],
  [
    "packages/process-model/src/excipient.ts",
    "packages/process-model/src/facility.ts",
    "packages/process-model/src/types.ts",
  ],
];

interface Manifest {
  dependencies?: Record<string, string>;
  exports?: Record<string, unknown>;
}

const manifestOf = (ws: Workspace): Manifest => JSON.parse(readFileSync(join(ws.dir, "package.json"), "utf8")) as Manifest;
const byName = new Map(WORKSPACES.map((w) => [w.name, w]));

interface Edge {
  from: string;
  fromWs: Workspace;
  spec: string;
}
const all: Edge[] = [];
const fileEdges = new Map<string, Set<string>>();
for (const ws of WORKSPACES) {
  for (const file of sourceFiles(ws)) {
    if (!fileEdges.has(file)) fileEdges.set(file, new Set());
    for (const spec of importsOf(file)) {
      all.push({ from: file, fromWs: ws, spec });
      if (spec.startsWith(".")) {
        const target = resolveRelative(file, spec);
        if (target && /\.(ts|tsx)$/.test(target) && workspaceOf(target)?.id === ws.id) fileEdges.get(file)!.add(target);
      }
    }
  }
}
const gapSpec = (spec: string): { pkg: string; sub: string } | null => {
  const m = /^(@gap\/[a-z-]+)(\/.*)?$/.exec(spec);
  return m ? { pkg: m[1]!, sub: m[2] ? "." + m[2] : "." } : null;
};

describe("architecture: layers, entry points, manifests", () => {
  it("sees every workspace and a sensible number of files", () => {
    expect(WORKSPACES).toHaveLength(9);
    expect(all.length).toBeGreaterThan(1000);
  });

  it("imports only workspaces in the allowed layers (no upward or sideways edges)", () => {
    const bad: string[] = [];
    for (const e of all) {
      const g = gapSpec(e.spec);
      if (!g) continue;
      const target = byName.get(g.pkg);
      if (!target) {
        bad.push(`${rel(e.from)} imports unknown package ${g.pkg}`);
      } else if (target.id !== e.fromWs.id && !ALLOWED_EDGES[e.fromWs.id]!.includes(target.id)) {
        bad.push(`${rel(e.from)}: ${e.fromWs.id} may not import ${target.id} (${e.spec})`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("uses only exported entry points: no deep @gap/x/src imports", () => {
    const bad: string[] = [];
    for (const e of all) {
      const g = gapSpec(e.spec);
      if (!g || g.sub === ".") continue;
      const target = byName.get(g.pkg);
      if (!target || target.id === e.fromWs.id) continue;
      const exp = manifestOf(target).exports ?? {};
      const bare = g.sub.replace(/[?#].*$/, "");
      const ok = Object.keys(exp).some((k) => k === bare || (k.endsWith("/*") && bare.startsWith(k.slice(0, -1))));
      if (!ok) bad.push(`${rel(e.from)}: ${e.spec} is not in the exports of ${g.pkg}`);
    }
    expect(bad).toEqual([]);
  });

  it("has no relative import that leaves its own workspace", () => {
    const bad: string[] = [];
    for (const e of all) {
      if (!e.spec.startsWith(".")) continue;
      const target = resolveRelative(e.from, e.spec);
      const tws = target ? workspaceOf(target) : undefined;
      if (!target) {
        bad.push(`${rel(e.from)}: ${e.spec} does not resolve to a file`);
      } else if (tws && tws.id !== e.fromWs.id) {
        bad.push(`${rel(e.from)}: ${e.spec} reaches into ${tws.id}; import ${tws.name} instead`);
      } else if (!tws) {
        bad.push(`${rel(e.from)}: ${e.spec} leaves every workspace`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("declares exactly the @gap/* packages it imports in package.json", () => {
    const bad: string[] = [];
    for (const ws of WORKSPACES) {
      const used = new Set<string>();
      for (const e of all) {
        const g = e.fromWs.id === ws.id ? gapSpec(e.spec) : null;
        if (g && g.pkg !== ws.name) used.add(g.pkg);
      }
      const declared = new Set(Object.keys(manifestOf(ws).dependencies ?? {}).filter((d) => d.startsWith("@gap/")));
      for (const u of used) if (!declared.has(u)) bad.push(`${ws.name} imports ${u} but does not declare it`);
      for (const d of declared) if (!used.has(d)) bad.push(`${ws.name} declares ${d} but never imports it`);
    }
    expect(bad).toEqual([]);
  });
});

describe("architecture: import cycles", () => {
  const found = cycles(fileEdges).map((c) => c.map((f) => rel(f)));
  const key = (c: string[]) => c.join(" | ");

  it("has no cycle outside the baseline", () => {
    const known = new Set(KNOWN_CYCLES.map(key));
    expect(found.filter((c) => !known.has(key(c))).map((c) => `NEW CYCLE (${c.length} files): ${key(c)}`)).toEqual([]);
  });

  it("has no stale baseline entry (a cycle that was fixed must be removed from KNOWN_CYCLES)", () => {
    const now = new Set(found.map(key));
    expect(KNOWN_CYCLES.filter((c) => !now.has(key(c))).map((c) => `FIXED, remove from KNOWN_CYCLES: ${key(c)}`)).toEqual([]);
  });
});
