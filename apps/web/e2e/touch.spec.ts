// Ease-of-use pass 3, job F (EOU3 row 22): every visible control is at least 24 x 24 CSS px (WCAG 2.2 AA 2.5.8) on the main pages at
// 390 and 1280 px. The 44 px target for a phone is reported as a list, not a failure. Fictional demo data only.
// The measurement runs in the "desktop" project and sets its own viewport, so the three-project run does not repeat it.
import { expect, test, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { goTo } from "./nav-helper";
import { measureTouch, summarise } from "./touch-helper";
import { seedDemo } from "./support/demo";

const WIDTHS = [390, 1280] as const;

async function openPlan(page: Page) {
  await goTo(page, "Sampling plan");
  await page.getByTestId("plan-list").getByRole("link").first().click();
  await expect(page.getByTestId("points-table")).toBeVisible();
}

const PAGES: { name: string; open: (page: Page) => Promise<void> }[] = [
  { name: "Home", open: async (page) => { await page.evaluate(() => (window.location.hash = "#/")); } },
  { name: "Gap", open: async (page) => { await page.evaluate(() => (window.location.hash = "#/gap")); } },
  { name: "TRD", open: async (page) => { await page.evaluate(() => (window.location.hash = "#/trd")); } },
  { name: "Sampling", open: openPlan },
  { name: "MBR", open: async (page) => { await page.evaluate(() => (window.location.hash = "#/mbr")); } },
  { name: "TRD interview", open: async (page) => { await page.evaluate(() => (window.location.hash = "#/interview")); } },
  { name: "Templates", open: async (page) => { await page.evaluate(() => (window.location.hash = "#/templates")); } },
];

test("every visible control is at least 24 x 24 px at 390 and 1280 px (44 px misses are listed)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "measured once, at its own widths");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./");
  await seedDemo(page, "arx", "#/");
  const report: Record<string, { total: number; under24: number; under44: number; list44: string[]; list24: string[] }> = {};
  const failures: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const p of PAGES) {
      await p.open(page);
      await page.waitForTimeout(400);
      const r = await measureTouch(page);
      const key = `${p.name} @${width}`;
      report[key] = { total: r.total, under24: r.under24.length, under44: r.under44.length, list24: summarise(r.under24), list44: summarise(r.under44) };
      if (r.under24.length) failures.push(`${key}: ${summarise(r.under24).join("; ")}`);
      // No horizontal page scroll at either width.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${key} scrolls sideways`).toBeLessThanOrEqual(0);
    }
  }
  if (process.env.TOUCH_LOG) writeFileSync(join(tmpdir(), "eou3f-touch.json"), JSON.stringify(report, null, 1));
  // The 44 px misses at phone width are information for the product owner, not a failure.
  console.log("44 px misses at 390:\n" + Object.entries(report).filter(([k, v]) => k.endsWith("@390") && v.under44).map(([k, v]) => `${k}: ${v.under44} (${v.list44.join("; ")})`).join("\n"));
  expect(failures, "controls under 24 x 24 px").toEqual([]);
});
