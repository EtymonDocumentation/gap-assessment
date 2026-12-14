// The sampling bill of materials: its page (a tab of the plan), the numbers, Word and HTML downloads, its own export history,
// accessibility and no sideways scrolling on desktop, tablet and phone. All data are fictional.
import { expect, test, type Page } from "@playwright/test";

import { tmpdir } from "node:os";
import { join } from "node:path";
import PizZip from "pizzip";
import { goTo, NOTICE_DOCUMENT } from "./nav-helper";
import { expectAccessible } from "./support/a11y";
import { expectNoSidewaysScroll } from "./support/layout";
import { downloadByTestId } from "./support/files";
import { seedDemo } from "./support/demo";

const SHOTS = tmpdir();
const INTRO = "Lists what may be used to take the PPQ samples. The batch record records what is actually used.";

test.beforeEach(async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
});

async function openBom(page: Page) {
  await page.goto("./");
  await seedDemo(page, "arx", "#/register");
  await goTo(page, "Sampling plan");
  await page.getByTestId("plan-list").getByRole("link").first().click();
  await expect(page.getByTestId("points-table")).toBeVisible();
  // The bill of materials is its own tab of the plan (no separate card on the Overview tab any more).
  await page.getByTestId("tab-bom").click();
  await expect(page.getByTestId("bom-view")).toBeVisible();
}

const wordText = (bytes: Buffer) => new PizZip(bytes).file("word/document.xml")!.asText().replace(/<[^>]+>/g, " ");

for (const [name, size] of [["desktop", { width: 1280, height: 900 }], ["tablet", { width: 820, height: 1100 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`the bill of materials page reads clearly and is accessible on ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openBom(page);
    await expect(page.getByTestId("bom-view").getByText(INTRO)).toBeVisible();
    await expect(page.getByTestId("bom-section-bom-still")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Still to be stated" })).toBeVisible();
    await expectNoSidewaysScroll(page, name);
    await expectAccessible(page, name);
    await page.screenshot({ path: join(SHOTS, `sampling-bom-${name}.png`), fullPage: true });
  });
}

test("each row total is the sum of its batch quantities", async ({ page }) => {
  await openBom(page);
  const tables = page.getByTestId("bom-view").locator("table.bom-table");
  expect(await tables.count()).toBeGreaterThan(0);
  const first = tables.first();
  const heads = await first.locator("thead th").allTextContents();
  const from = heads.indexOf("Sampling points") + 1;
  const to = heads.indexOf("Total");
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  const rows = first.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
  for (let r = 0; r < (await rows.count()); r++) {
    const cells = (await rows.nth(r).locator("th, td").allTextContents()).map((t) => parseInt(t, 10));
    const sum = cells.slice(from, to).reduce((a, b) => a + b, 0);
    expect(cells[to], `row ${r + 1}`).toBe(sum);
  }
});

test("Word and HTML downloads carry the notice and the intro, and each is in the bill of materials export history", async ({ page }) => {
  await openBom(page);
  const word = await downloadByTestId(page, "bom-download-word");
  expect(word.file).toMatch(/^sampling-bom-.*\.docx$/);
  const text = wordText(word.bytes);
  expect(text).toContain(NOTICE_DOCUMENT);
  expect(text).toContain(INTRO);
  expect(text).toContain("Still to be stated");
  expect(text).not.toMatch(/filing category/i);
  const html = await downloadByTestId(page, "bom-download-html");
  expect(html.file).toMatch(/^sampling-bom-.*\.html$/);
  const h = html.bytes.toString("utf8");
  expect(h).toContain(NOTICE_DOCUMENT);
  expect(h).toContain(INTRO);
  const region = page.getByRole("region", { name: "Bill of materials export history table" });
  await expect(region.getByRole("cell", { name: "Sampling bill of materials (Word)" })).toBeVisible();
  await expect(region.getByRole("cell", { name: "Sampling bill of materials (HTML)" })).toBeVisible();
});
