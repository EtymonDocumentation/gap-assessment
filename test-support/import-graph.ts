/**
 * Import graph of the repo's production source files, used by the architecture test (tests/architecture.test.ts at the
 * repo root). Regex over `import ... from`, `export ... from`, side-effect imports and `import("...")`; no TypeScript
 * parser, so it stays fast and has no dependency. Test files and e2e specs are not part of the graph.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export const REPO_ROOT = resolve(import.meta.dirname, "..");

export interface Workspace {
  /** Short id used in the rules: "engine", "web", "server", "content". */
  id: string;
  /** npm name, e.g. "@gap/engine". */
  name: string;
  /** Absolute folder of the workspace. */
  dir: string;
  /** Absolute folders whose files count as production source. */
  sourceDirs: string[];
}

export const WORKSPACES: Workspace[] = [
  ...["process-model", "risk", "sampling", "engine", "docx", "renderers"].map((id) => ({
    id,
    name: `@gap/${id}`,
    dir: join(REPO_ROOT, "packages", id),
    sourceDirs: [join(REPO_ROOT, "packages", id, "src")],
  })),
  // content/ holds YAML next to a few .ts loaders; its tests live in content/test and are not production source.
  { id: "content", name: "@gap/content", dir: join(REPO_ROOT, "content"), sourceDirs: [join(REPO_ROOT, "content")] },
  { id: "web", name: "@gap/web", dir: join(REPO_ROOT, "apps", "web"), sourceDirs: [join(REPO_ROOT, "apps", "web", "src")] },
  { id: "server", name: "@gap/server", dir: join(REPO_ROOT, "apps", "server"), sourceDirs: [join(REPO_ROOT, "apps", "server", "src")] },
];

const CODE = /\.(ts|tsx)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", "test", "tests", "e2e", "e2e-server"]);

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, out);
    } else if (CODE.test(name) && !name.endsWith(".d.ts") && !/\.(test|spec)\.tsx?$/.test(name)) {
      out.push(full);
    }
  }
}

export function sourceFiles(ws: Workspace): string[] {
  const out: string[] = [];
  for (const d of ws.sourceDirs) walk(d, out);
  return out.sort();
}

export interface ImportEdge {
  from: string; // absolute file
  spec: string; // the specifier as written
}

const PATTERNS = [
  /(?:^|\n)\s*(?:import|export)\s[^"'`;]*?\sfrom\s*["']([^"']+)["']/g,
  /(?:^|\n)\s*import\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
];

export function importsOf(file: string): string[] {
  let text = readFileSync(file, "utf8");
  text = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
  const specs = new Set<string>();
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) specs.add(m[1]!);
  }
  return [...specs];
}

/** Resolve a relative specifier to a file on disk (code with extension or index, or an asset as written). */
export function resolveRelative(fromFile: string, spec: string): string | null {
  // Sources import "./x.js" for a file that is x.ts (NodeNext style).
  const clean = spec.replace(/[?#].*$/, "").replace(/\.js$/, "");
  const base = resolve(dirname(fromFile), clean);
  const tries = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")];
  for (const t of tries) {
    if (existsSync(t) && statSync(t).isFile()) return t;
  }
  return null;
}

export function workspaceOf(file: string): Workspace | undefined {
  // Longest folder wins (content/ is a workspace of its own and not inside another).
  return WORKSPACES.filter((w) => file === w.dir || file.startsWith(w.dir + sep)).sort((a, b) => b.dir.length - a.dir.length)[0];
}

export function rel(file: string): string {
  return relative(REPO_ROOT, file).split(sep).join("/");
}

/** Tarjan strongly-connected components over file-to-file edges; returns only components with a real cycle. */
export function cycles(edges: Map<string, Set<string>>): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const found: string[][] = [];
  const visit = (v: string): void => {
    idx.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of edges.get(v) ?? []) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, idx.get(w)!));
      }
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) found.push(comp.sort());
    }
  };
  for (const v of [...edges.keys()].sort()) if (!idx.has(v)) visit(v);
  return found.sort((a, b) => a[0]!.localeCompare(b[0]!));
}
