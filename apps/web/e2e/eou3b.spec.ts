// EOU3 job B: the TRD interview's three non-answer states (Skip, Not applicable, TBD (to be decided)), the one progress line, coming back to the
// same question in one-at-a-time mode, and the TRD start page with one main route. Fictional data.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SHOTS = tmpdir();
const hash = (page: Page, h: string) => page.evaluate((x) => (window.location.hash = x), h);
const card = (page: Page, key: string) => page.getByTestId(`iv-card-${key}`);

test.beforeEach(async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
});

async function newProject(page: Page) {
  await page.goto("./");
  await page.getByRole("button", { name: "Start a new project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Project title").fill("Interview states (fictional)");
  await dialog.getByLabel("Responder name").fill("A. Reviewer (fictional)");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What does this assessment cover?" })).toBeVisible();
  await hash(page, "#/trd");
}

async function startInterview(page: Page) {
  await newProject(page);
  await page.getByTestId("trd-interview-btn").click();
  await page.getByTestId("start-kind-later").check();
  await page.getByTestId("start-next").click();
  await page.getByTestId("start-next").click();
  await expect(page.getByTestId("trd-interview")).toBeVisible();
}

async function expectAccessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("\n"), label).toBe("");
}

test("three states, each with its own word mark, counted apart in one progress line", async ({ page }) => {
  test.setTimeout(120_000);
  await startInterview(page);
  const version = card(page, "detail:presentation");
  await expect(version.getByTestId("iv-exit-help")).toContainText("Not applicable");
  await expect(version.getByTestId("iv-exit-help")).toContainText("TBD (to be decided)");
  // The old third exit is gone.
  await expect(page.getByTestId("iv-dontknow")).toHaveCount(0);
  await expect(page.getByTestId("trd-interview")).not.toContainText("Don't know yet");
  await page.screenshot({ path: join(SHOTS, "eou3b-01-interview-buttons.png") });

  const site = card(page, "detail:site");
  await site.getByTestId("iv-tbd").click();
  await expect(site.getByTestId("iv-status")).toContainText("TBD (to be decided)");
  const na = card(page, "detail:presentation");
  await na.getByTestId("iv-na").click();
  await na.getByTestId("iv-na-reason").fill("Not part of this transfer (fictional).");
  await na.getByTestId("iv-exit-save").click();
  await expect(na.getByTestId("iv-status")).toContainText("Not applicable");
  const line = page.getByTestId("iv-progress");
  await expect(line).toContainText(/\d+ answered, 1 not applicable, 1 TBD \(to be decided\), .*\d+ not answered yet/);
  await page.getByTestId("iv-progress").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, "eou3b-02-states-and-progress.png") });
  await expectAccessible(page, "interview states");
});

test("one at a time: Skip shows its own mark, and leaving and coming back returns to the same question with the progress line in view", async ({ page }) => {
  test.setTimeout(120_000);
  await startInterview(page);
  await page.getByTestId("iv-one").check();
  const mode = page.getByTestId("iv-one-mode");
  await expect(mode).toBeVisible();
  await expect(page.getByTestId("iv-one-progress")).toBeVisible();
  await mode.getByTestId("iv-next").click();
  await mode.getByTestId("iv-skip").click();
  await page.getByTestId("iv-back").click();
  await expect(mode.getByTestId("iv-skipped-mark")).toContainText("Skipped for now");
  await expect(mode.getByTestId("iv-status")).toContainText("Not answered yet");
  await expect(mode.getByTestId("iv-exit-help")).toContainText("Skip");
  const position = page.getByTestId("iv-position");
  await mode.getByTestId("iv-next").click();
  await mode.getByTestId("iv-next").click();
  const where = (await position.textContent())!;
  const prompt = (await mode.getByTestId("iv-prompt").textContent())!;
  expect(where).not.toMatch(/^Question 1 of/);
  await page.screenshot({ path: join(SHOTS, "eou3b-03-one-at-a-time.png") });

  // Leave to the Document tab and come back by the Interview tab.
  await page.getByRole("tab", { name: /^Output|Document/ }).first().click();
  await expect(page.getByTestId("trd-interview")).toHaveCount(0);
  await page.getByRole("tab", { name: /Interview/ }).first().click();
  await expect(page.getByTestId("iv-one-mode")).toBeVisible();
  await expect(page.getByTestId("iv-one-mode").getByTestId("iv-prompt")).toHaveText(prompt);
  await expect(page.getByTestId("iv-position")).toHaveText(where);
  await expect(page.getByTestId("iv-one-progress")).toBeVisible();
  await page.screenshot({ path: join(SHOTS, "eou3b-04-return-to-question.png") });
});

test("the open-item line says what its number counts", async ({ page }) => {
  test.setTimeout(120_000);
  await startInterview(page);
  const open = page.getByTestId("iv-open-line");
  await expect(open).toContainText("In the TRD itself");
  await expect(open).toContainText("blank fields in the text");
});

for (const size of [{ w: 1280, h: 900, n: "1280" }, { w: 390, h: 844, n: "390" }]) {
  test(`the TRD start page at ${size.n} px: the interview first, other ways under their own heading, no sideways scroll`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: size.w, height: size.h });
    await newProject(page);
    const main = page.getByTestId("trd-interview-start");
    const other = page.getByTestId("trd-other-ways");
    await expect(main).toBeVisible();
    await expect(other).toContainText("Other ways to start");
    await expect(page.getByTestId("trd-from-project")).toHaveCount(0);
    await expect(page.getByTestId("trd-title-input")).toHaveValue("");
    const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(scrolls).toBe(false);
    await page.screenshot({ path: join(SHOTS, `eou3b-05-trd-start-${size.n}.png`), fullPage: true });
    await expectAccessible(page, `start page ${size.n}`);
  });
}
