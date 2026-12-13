// Ease-of-use pass 3, job E (rows 26, 27, 29): the numbers on the cards agree with the tables, the download check does not contradict the
// open-items question, the automatic file name is short, and "Before you start" follows the documents.
// (Rows 15, 16, 17, 23, 30 and 32 are server-mode pages: apps/web/e2e-server/eou3e.spec.ts.)
// Fictional data only. Screenshots go to %TEMP%\eou3e-NN-<name>.png (desktop width, and 390 px where named).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { goTo, openDemo, openDownloads } from "./nav-helper";

async function expectAccessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

const shot = (page: Page, name: string, only?: "desktop" | "phone") => {
  const project = test.info().project.name;
  return (only ? project === only : project === "desktop") ? page.screenshot({ path: join(tmpdir(), `eou3e-${name}.png`), fullPage: true }) : Promise.resolve(undefined);
};

async function openPlan(page: Page) {
  await page.goto("./");
  await openDemo(page, "arx", "#/");
  await goTo(page, "Sampling plan");
  await page.getByTestId("plan-list").getByRole("link").first().click();
  await expect(page.getByTestId("points-table")).toBeVisible();
}

test("row 26: the sampling card and the plan's Open items table give the same number, and the card says what part is the design review", async ({ page }) => {
  test.setTimeout(120_000);
  await openPlan(page);
  const heading = await page.getByRole("heading", { name: /^Open items \(\d+\)$/ }).innerText();
  const n = Number(/\((\d+)\)/.exec(heading)![1]);
  expect(n, "the demo plan has open items").toBeGreaterThan(0);
  await page.evaluate(() => (window.location.hash = "#/"));
  const state = page.getByTestId("doc-card-state-sampling");
  await expect(state).toContainText(`${n} open ${n === 1 ? "item" : "items"}`);
  // The design review questions are part of that number, and the card says so in the same words as the plan's Overview line.
  const text = await state.innerText();
  if (/design review/.test(text)) expect(text).toMatch(/\(including (design review: .+|\d+ design review questions? not answered yet.*)\)/);
  await shot(page, "05-sampling-card-count");
  await expectAccessible(page, "home cards");
});

test("row 27: no 'No problems found' next to 'Download with open items?'; the check says the open items once; the file name is short", async ({ page }) => {
  test.setTimeout(120_000);
  await openPlan(page);
  const heading = await page.getByRole("heading", { name: /^Open items \(\d+\)$/ }).innerText();
  const n = Number(/\((\d+)\)/.exec(heading)![1]);
  await openDownloads(page);
  const ok = page.getByTestId("sampling-check-ok");
  await expect(ok).toContainText("No problems found with the file.");
  await expect(ok).toContainText(`${n} open ${n === 1 ? "item is" : "items are"} still open`);
  await shot(page, "06-download-check");
  // The question that follows says the same number.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await page.getByTestId("sampling-download-html").click();
      const dialog = page.getByRole("dialog", { name: "Download with open items?" });
      await expect(dialog).toContainText(`${n} open ${n === 1 ? "item" : "items"}`);
      await shot(page, "07-download-question");
      await dialog.getByRole("button", { name: "Download anyway" }).click();
    })(),
  ]);
  const name = download.suggestedFilename();
  expect(name.length, `${name} is short`).toBeLessThan(60);
  expect(name).toMatch(/^sampling-plan-[a-z]+-\d+-[a-z0-9-]*\d{4}-\d{2}-\d{2}\.html$/);
  // The Word file gets the same short stem (the preview says which name it will have only after the download, so the name is read from the download).
  const [word] = await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await page.getByTestId("sampling-download-word").click();
      await page.getByRole("button", { name: "Download anyway" }).click();
    })(),
  ]);
  expect(word.suggestedFilename().length).toBeLessThan(60);
  expect(word.suggestedFilename()).toMatch(/^sampling-plan-[a-z]+-\d+-.*\.docx$/);
});

test("row 29: 'Before you start' lists only the documents that are not started, and is left out when none is left", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("./");
  // No project: the box is open and names every document this site makes.
  const box = page.getByTestId("before-you-start");
  await expect(box).toHaveAttribute("open", "");
  for (const id of ["gap", "trd", "sampling", "mbr", "risk", "excipient"]) await expect(box.getByTestId(`needs-${id}`)).toBeVisible();
  await expect(box.getByTestId("needs-trd")).toContainText("TRD:");
  await shot(page, "08-before-you-start-none");
  await openDemo(page, "arx", "#/");
  await expect(page.getByTestId("home-chain")).toBeVisible();
  // With a project: each document's line is there exactly when its card says "Not started".
  const ids = ["gap", "trd", "sampling", "mbr", "risk", "excipient"];
  let notStarted = 0;
  for (const id of ids) {
    const card = page.getByTestId(`doc-card-state-${id}`);
    if ((await card.count()) === 0) {
      await expect(page.getByTestId(`needs-${id}`)).toHaveCount(0);
      continue;
    }
    const idle = ((await card.innerText()) ?? "").trim() === "Not started";
    if (idle) notStarted++;
    await expect(page.getByTestId(`needs-${id}`)).toHaveCount(idle ? 1 : 0);
  }
  // The whole box is gone when every document is started.
  await expect(page.getByTestId("before-you-start")).toHaveCount(notStarted > 0 ? 1 : 0);
  await shot(page, "09-before-you-start-demo");
  await expectAccessible(page, "home with a demo");
});
