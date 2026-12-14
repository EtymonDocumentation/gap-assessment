import { writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

/**
 * Builds the three fictional demo projects ONCE per test run, with the very same code the app runs (the vite config's YAML plugin makes the
 * content loadable in Node), and writes them to a temporary file that support/demo.ts reads. Before this, every test that needed a demo
 * rebuilt it through the screen (several seconds each, three times over for the three screen sizes). The few specs that test the real
 * "Open demo" flow (demo-open.spec.ts and the home-page checks) still build it through the screen.
 *
 * Seeded data is a plain copy of the built demo, so it cannot drift from the app: it is made by the app's own `buildDemo` and the
 * app's own library-snapshot functions on every run, never stored in the repo.
 */
export const SEED_ENV = "GAP_E2E_SEED_FILE";

export default async function globalSetup(): Promise<() => Promise<void>> {
  const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const server = await createServer({
    root: webRoot,
    configFile: join(webRoot, "vite.config.ts"),
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const seeds: Record<string, unknown> = {};
  try {
    const build = (await server.ssrLoadModule("/src/demo-build.ts")) as typeof import("../../src/demo-build");
    const engine = (await server.ssrLoadModule("@gap/engine")) as typeof import("@gap/engine");
    const { demos } = (await server.ssrLoadModule("@gap/content")) as typeof import("@gap/content");
    for (const id of Object.keys(build.DEMO_NAMES) as (keyof typeof build.DEMO_NAMES)[]) {
      seeds[id] = {
        project: build.buildDemo(id),
        // The same two library entries the app adds when a demo is opened (store.ts openDemo).
        tables: engine.demoSamplingTables(demos[id]),
        subsections: engine.demoSubsectionLibrary(demos[id]),
      };
    }
  } finally {
    await server.close();
  }
  const file = join(tmpdir(), `gap-e2e-seed-${process.pid}.json`);
  writeFileSync(file, JSON.stringify(seeds), "utf8");
  process.env[SEED_ENV] = file;
  return async () => {
    rmSync(file, { force: true });
  };
}
