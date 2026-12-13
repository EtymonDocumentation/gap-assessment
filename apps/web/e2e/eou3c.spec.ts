// Ease-of-use pass 3, job C: templates never drop content silently. The TRD under a template's headings asks what to do with each section the template
// has no heading for (nothing preselected, the download waits, the choice is remembered), each set-up page says which document it is for and can copy to the
// other one, the template version is read from the file or shown as "Not set", and the file inputs look like the site's buttons.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import PizZip from "pizzip";
import { addTemplate, buildTemplate, confirmTbd } from "./word-template-helper";
import { checkWordKind, goTo, openDemo } from "./nav-helper";

test.beforeEach(async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
});

const shot = (page: Page, name: string) => (test.info().project.name === "desktop" ? page.screenshot({ path: join(tmpdir(), `eou3c-${name}.png`), fullPage: true }) : Promise.resolve(undefined));

async function expectAccessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page, label: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${label}: the page scrolls sideways by ${over}px`).toBeLessThanOrEqual(1);
}

async function openTrdOutput(page: Page) {
  await goTo(page, "TRD");
  await page.getByTestId("trd-list-table").getByRole("link").first().click();
  await expect(page.getByTestId("trd-tabs")).toBeVisible();
  await page.getByTestId("trd-tab-output").click();
}

async function pickTemplate(page: Page) {
  const value = await page.locator("select option", { hasText: "Harbourlight SOP (fictional)" }).first().getAttribute("value");
  await page.getByRole("combobox", { name: "Template", exact: true }).selectOption(value!);
}

const textOf = (xml: string) => xml.replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "");

test("sections with no heading: each needs a choice, nothing is preselected, the download waits, the choice is remembered", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await openDemo(page, "arx");
  await addTemplate(page);
  await openTrdOutput(page);
  await checkWordKind(page, /A template's headings/);
  await pickTemplate(page);
  await page.getByTestId("trd-match-links").getByRole("link", { name: "Match your headings" }).click();
  await page.getByTestId("trd-match-confirm-all").click();
  for (let i = 0; i < 8; i++) {
    const replace = page.getByTestId(`trd-match-row-${i}`).getByRole("radio", { name: "Replace it" });
    if ((await replace.count()) > 0) await replace.check();
  }
  await page.getByTestId("trd-match-save").click();
  await expect(page.getByTestId("trd-match-status")).toContainText(/saved/i);
  await page.getByRole("link", { name: /Back to the TRD/ }).click();
  await page.getByTestId("trd-tab-output").click();
  await checkWordKind(page, /A template's headings/);
  await pickTemplate(page);

  // The list, before any choice: every section named, three options each, none checked, the download button waiting.
  const list = page.locator('section[data-testid$="-unplaced"]').first();
  await expect(list).toBeVisible();
  await expect(list).toContainText(/\d+ sections? (has|have) no heading in your template/);
  const sections = list.locator("fieldset");
  const n = await sections.count();
  expect(n).toBeGreaterThan(2);
  await expect(list.getByRole("status")).toContainText(`0 of ${n} chosen`);
  await expect(list.locator('input[type="radio"]:checked')).toHaveCount(0);
  await expect(sections.first().getByRole("radio")).toHaveCount(3);
  await expect(sections.first()).toContainText("Put under the nearest heading (");
  await expect(page.getByTestId("trd-download-word")).toBeDisabled();
  await expect(page.getByText(/Choose what happens to \d+ sections? with no heading in your template/).first()).toBeVisible();
  await expectNoSidewaysScroll(page, "unmatched sections list");
  await expectAccessible(page, "unmatched sections list");
  await shot(page, "01-unmatched-sections");

  // "Same for all" answers every section; then one of each is set by hand: the first at the end, the second under the nearest heading, the third left out.
  const titles = await sections.locator("legend").allInnerTexts();
  await sections.nth(0).getByRole("radio", { name: /^Keep at the end/ }).check();
  await expect(list.getByRole("status")).toContainText(`1 of ${n} chosen`);
  await expect(page.getByTestId("trd-download-word")).toBeDisabled();
  await list.getByRole("button", { name: "Keep at the end" }).first().click();
  await sections.nth(1).getByRole("radio", { name: /^Put under the nearest heading/ }).check();
  await sections.nth(2).getByRole("radio", { name: /^Leave out/ }).check();
  await expect(list.getByRole("status")).toContainText("All chosen");
  await expect(page.getByTestId("trd-download-word")).toBeEnabled();

  // Remembered per template and document: still there after a reload.
  await page.reload();
  await page.getByTestId("trd-tab-output").click();
  await checkWordKind(page, /A template's headings/);
  await pickTemplate(page);
  await expect(list.getByRole("status")).toContainText("All chosen");
  await expect(sections.nth(2).getByRole("radio", { name: /^Leave out/ })).toBeChecked();

  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("trd-download-word").click().then(() => confirmTbd(page))]);
  const text = textOf(new PizZip(await readFile(await dl.path())).file("word/document.xml")!.asText());
  // The first section is under "Additional content", the third is named as left out by choice.
  expect(text).toContain("Additional content");
  expect(text).toMatch(/left out by choice/i);
  expect(text).not.toMatch(/no choice was made/i);
  expect(text).toContain(titles[0]!.trim());

  // A choice can be changed: the file follows it.
  await sections.nth(2).getByRole("radio", { name: /^Keep at the end/ }).check();
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByTestId("trd-download-word").click().then(() => confirmTbd(page))]);
  const text2 = textOf(new PizZip(await readFile(await dl2.path())).file("word/document.xml")!.asText());
  expect(text2).toContain(titles[2]!.trim());
});

test("each set-up page says which document it is for, offers Accept all suggestions and Copy to the other document, and asks plainly", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("./");
  await openDemo(page, "arx");
  await addTemplate(page);
  await openTrdOutput(page);
  await checkWordKind(page, /A template's headings/);
  await pickTemplate(page);
  await page.getByTestId("trd-match-links").getByRole("link", { name: "Match your headings" }).click();

  await expect(page.getByText(/This set-up is for the TRD/).first()).toBeVisible();
  await expect(page.getByTestId("trd-match-confirm-all")).toHaveText("Accept all suggestions");
  // Nothing is placed yet, so there is nothing to copy, and the button says why.
  await expect(page.getByTestId("copy-to-other-button")).toBeDisabled();
  await page.getByTestId("trd-match-confirm-all").click();
  // A heading with content and no pick: a plain prompt, not a red error.
  await page.getByTestId("trd-match-save").click();
  const prompt = page.getByTestId("trd-match-prompt");
  await expect(prompt).toContainText('Choose "Replace it" or "Keep it above Cascade\'s content" for:');
  await expect(page.getByTestId("trd-match-error")).toHaveCount(0);
  await expect(prompt).not.toHaveAttribute("role", "alert");
  for (let i = 0; i < 8; i++) {
    const replace = page.getByTestId(`trd-match-row-${i}`).getByRole("radio", { name: "Replace it" });
    if ((await replace.count()) > 0) await replace.check();
  }
  await expect(prompt).toHaveCount(0);
  await page.getByTestId("trd-match-save").click();
  await expect(page.getByTestId("trd-match-status")).toContainText(/saved/i);
  await expectNoSidewaysScroll(page, "TRD set-up page");
  await expectAccessible(page, "TRD set-up page");
  await shot(page, "02-setup-header-copy");

  // Copy to the other document: the gap assessment set-up gets what fits; what did not is listed.
  await page.getByTestId("copy-to-other-button").click();
  const result = page.getByTestId("copy-to-other-result");
  await expect(result).toContainText(/Copied \d+ sections? to the gap assessment set-up/);
  await expect(result).toContainText(/Not copied|Everything fitted/);

  // The gap assessment's own page says it is for the gap assessment.
  await page.evaluate(() => (window.location.hash = "#/templates"));
  await page.getByRole("link", { name: /heading placement/i }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /^Heading placement for the gap assessment:/ })).toBeVisible();
  await expect(page.getByTestId("copy-to-other-button")).toBeVisible();
  await expectAccessible(page, "gap set-up page");
});

test("the template version is read from the file's properties, or shown as Not set and typed", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window.location.hash = "#/templates"));
  await expect(page.getByRole("heading", { level: 1, name: "Templates" })).toBeVisible();
  const emptyCore =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">';
  const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const withCore = (inner: string) => {
    const zip = new PizZip(buildTemplate());
    zip.file("docProps/core.xml", `${emptyCore}${inner}</cp:coreProperties>`);
    return Buffer.from(zip.generate({ type: "uint8array" }));
  };

  await page.getByLabel(/^Template file/).setInputFiles({ name: "with-version.docx", mimeType: docx, buffer: withCore("<cp:version>4.2</cp:version><cp:revision>9</cp:revision>") });
  const form = page.getByRole("form", { name: /^Add with-version\.docx/ });
  await expect(form.getByLabel(/^Version/)).toHaveValue("4.2");
  await expect(form.getByTestId("add-version-hint")).toContainText("Read from the Word file");
  await shot(page, "03-version-from-file");
  await form.getByRole("button", { name: "Cancel" }).click();

  // A save counter (cp:revision) is not a version: it is never used.
  await page.getByLabel(/^Template file/).setInputFiles({ name: "no-version.docx", mimeType: docx, buffer: withCore("<cp:revision>9</cp:revision>") });
  const form2 = page.getByRole("form", { name: /^Add no-version\.docx/ });
  await expect(form2.getByLabel(/^Version/)).toHaveValue("");
  await expect(form2.getByLabel(/^Version/)).toHaveAttribute("placeholder", "Not set");
  await expect(form2.getByTestId("add-version-hint")).toContainText("Not set");
  await expectAccessible(page, "add form with Not set");
  await shot(page, "03-version-not-set");
  await form2.getByRole("button", { name: "Add to library" }).click();
  await expect(form2.getByRole("alert")).toContainText("Type a version");
  await form2.getByLabel(/^Version/).fill("7");
  await form2.getByRole("button", { name: "Add to library" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Library (1)" })).toBeVisible();
  await expect(page.getByText("Version 7").first()).toBeVisible();
});

test("the file inputs look like the site's buttons, and the sample templates line has no question mark inside it", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window.location.hash = "#/templates"));
  await expect(page.getByRole("heading", { level: 1, name: "Templates" })).toBeVisible();
  // The native "Choose File" button takes the site's button look (same border, radius and height as .btn).
  const style = await page.getByLabel(/^Template file/).evaluate((el) => {
    const s = getComputedStyle(el, "::file-selector-button");
    return { radius: s.borderTopLeftRadius, minHeight: s.minHeight, border: s.borderTopWidth };
  });
  expect(style).toEqual({ radius: "6px", minHeight: "38px", border: "1px" });
  await expect(page.getByTestId("samples-note")).toContainText("fictional");
  await expect(page.getByRole("button", { name: "Help: the sample templates" })).toHaveCount(0);
  await expectNoSidewaysScroll(page, "Templates page");
  await expectAccessible(page, "Templates page");
  await shot(page, "04-file-inputs");
});
