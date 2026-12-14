import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectNotice, openDemo } from "../nav-helper";

/** The three fictional demos by the short names the specs use, and the id each has in the content (see global-setup.ts). */
export const SEED_IDS = { arx: "arx-217", syr: "syr-305", mid: "syr-305-mid" } as const;
export type DemoKey = keyof typeof SEED_IDS;

interface Seed {
  project: unknown;
  tables: { id: string; [k: string]: unknown }[];
  subsections: { id: string; [k: string]: unknown }[];
}

let cached: Record<string, Seed> | null = null;
function seeds(): Record<string, Seed> {
  const file = process.env.GAP_E2E_SEED_FILE;
  if (!file) throw new Error("The demo seed file is missing: global-setup.ts did not run (run the specs with the web playwright config).");
  return (cached ??= JSON.parse(readFileSync(file, "utf8")) as Record<string, Seed>);
}

/**
 * Puts a ready demo project into this browser's storage and reloads, so the app starts with that project open: the same state
 * "Open demo" leaves (project in My projects, its sampling table and plan subsections in the libraries), without building the demo through
 * the screen (several seconds, three times over for three screen sizes). The app still adds the project's start version itself on load.
 * Use `openDemo` from nav-helper only in specs that test the Open demo flow itself.
 *
 * `then` is a hash route to land on, like openDemo's third argument. The page must be at the app's own address (a `goto("./")` first).
 */
export async function seedDemo(page: Page, which: DemoKey = "arx", then?: string): Promise<void> {
  const seed = seeds()[SEED_IDS[which]];
  if (!seed) throw new Error(`No seeded demo for ${which}`);
  await page.evaluate(async (s) => {
    const open = (db: string, store: string) =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(db);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const put = async (db: string, store: string, rows: [string, unknown][]) => {
      const conn = await open(db, store);
      await new Promise<void>((resolve, reject) => {
        const tx = conn.transaction(store, "readwrite");
        for (const [key, value] of rows) tx.objectStore(store).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      conn.close();
    };
    const now = new Date().toISOString();
    // The keys and shapes are the ones the stores use (store.ts, sampling-tables-store.ts, subsections-library-store.ts).
    await put("keyval-store", "keyval", [["gap-assessment:project", s.project]]);
    await put("gap-sampling-tables", "tables", s.tables.map((t) => [t.id, { ...t, createdAt: now, updatedAt: now, history: [{ at: now, action: "created" }] }]));
    await put("gap-plan-subsections", "items", s.subsections.map((t) => [t.id, { ...t, createdAt: now, updatedAt: now, history: [{ at: now, action: "created" }] }]));
  }, seed);
  await page.reload();
  // The app has drawn and finished reading its storage once the "Loading..." line is gone.
  await expect(page.locator("header.app-header")).toBeVisible();
  await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0);
  if (then) await page.evaluate((h) => (window.location.hash = h), then);
}

/** Seeded demo opened on its gap register: what the specs' local `loadDemo` helpers did through the screen. */
export async function loadSeededDemo(page: Page, which: DemoKey = "arx", opts: { notice?: boolean } = {}): Promise<void> {
  await page.goto("./");
  if (opts.notice) await expectNotice(page);
  await seedDemo(page, which, "#/register");
  await expect(page.getByRole("heading", { level: 1, name: "Gap register" })).toBeVisible();
}


/**
 * The demo opened through the screen (the real "Open demo" button, several seconds), landing on the gap register. Only for specs that test
 * the demo-opening flow itself; everything else uses loadSeededDemo.
 */
export async function loadDemoOnScreen(page: Page, which: DemoKey = "arx", opts: { notice?: boolean } = {}): Promise<void> {
  await page.goto("./");
  if (opts.notice) await expectNotice(page);
  await openDemo(page, which, "#/register");
  await expect(page.getByRole("heading", { level: 1, name: "Gap register" })).toBeVisible();
}

/** Goes to a page by its hash route (for example "#/register"), without clicking through the menu. */
export async function go(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => (window.location.hash = h), hash);
}
