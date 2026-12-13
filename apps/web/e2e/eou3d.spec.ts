// Ease-of-use pass 3, job D (rows 19 to 21): import and export of projects and single documents.
//  - Import asks what to do with the file (nothing preselected): "Import as a new project" or "Replace an existing project". Replace says what
//    changes, needs a confirm and a reason, and keeps the replaced state in the version history.
//  - A file that cannot be opened says why in plain words (no schemaVersion, no "validation").
//  - Each document can be exported on its own from its page's Export menu, and imported into a project; the page says what the file holds.
// Fictional data only. Screenshots go to %TEMP%\eou3d-NN-<name>.png (desktop width only).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { goTo, openDemo } from "./nav-helper";

test.beforeEach(async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
});

const shot = (page: Page, name: string) => (test.info().project.name === "desktop" ? page.screenshot({ path: join(tmpdir(), `eou3d-${name}.png`), fullPage: true }) : Promise.resolve(undefined));

async function expectAccessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page, label: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${label}: the page scrolls sideways by ${over}px`).toBeLessThanOrEqual(1);
}

const importInput = (page: Page) => page.getByLabel("Project or document JSON file to import");

async function openHomeWithDemo(page: Page) {
  await page.goto("./");
  await openDemo(page, "arx", "#/");
  await expect(page.getByTestId("open-project")).toBeVisible();
}

/** Exports the open project from Home and returns the file's text. */
async function exportProject(page: Page): Promise<{ path: string; text: string }> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export project (JSON)" }).click()]);
  const path = (await download.path()) as string;
  return { path, text: readFileSync(path, "utf8") };
}

test("import asks what to do (nothing preselected); replace says what changes, needs a reason, and the old state stays in the version history", async ({ page }) => {
  test.setTimeout(180_000);
  await openHomeWithDemo(page);
  const original = await exportProject(page);
  // After an export the page names the file and says what it holds.
  await expect(page.getByTestId("export-note")).toContainText("Exported");
  await expect(page.getByTestId("export-note")).toContainText("holds the whole project");
  const project = JSON.parse(original.text);
  const plans = project.sampling.plans.length as number;
  expect(plans, "the demo has a sampling plan to lose").toBeGreaterThan(0);

  // The file to import: the same project with its sampling plans and batch records taken out.
  const smaller = JSON.parse(original.text);
  smaller.sampling.plans = [];
  smaller.mbr.records = [];
  await importInput(page).setInputFiles({ name: "smaller-project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(smaller)) });

  // Nothing is preselected, the page says in a line what each option does, and nothing happens until a choice is made.
  await expect(page.getByTestId("import-choice")).toBeVisible();
  await expect(page.getByTestId("import-choice-new")).not.toBeChecked();
  await expect(page.getByTestId("import-choice-replace")).not.toBeChecked();
  await expect(page.getByTestId("import-choice-help")).toContainText("Import as a new project");
  await expect(page.getByTestId("import-choice-help")).toContainText("Replace an existing project");
  await expect(page.getByTestId("import-go")).toHaveCount(0);
  await expectAccessible(page, "import choice");
  await expectNoSidewaysScroll(page, "import choice");
  await shot(page, "01-import-choice");

  // Replace: which project comes first, and the button says why it cannot go on.
  await page.getByTestId("import-choice-replace").check();
  await expect(page.getByTestId("import-target")).toHaveValue("");
  await expect(page.getByTestId("import-go")).toBeDisabled();
  await expect(page.getByTestId("import-problem")).toContainText("Choose which project");
  await page.getByTestId("import-target").selectOption({ index: 1 });
  await expect(page.getByTestId("import-what-changes")).toContainText("This will replace what the project");
  await page.getByTestId("import-go").click();

  // The confirm: what changes, and a reason is required (it is logged).
  const dialog = page.getByRole("dialog", { name: "Replace now?" });
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("replace-summary")).toContainText("holds");
  await dialog.getByTestId("replace-confirm").click();
  await expect(dialog.getByRole("alert")).toContainText("Say why it is replaced");
  await dialog.getByTestId("replace-reason").fill("Corrected file from the sending site (fictional)");
  // EOU3 job E: the red line goes as soon as the reason is valid (it used to stay beside a good answer).
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  if (test.info().project.name === "desktop") await page.screenshot({ path: join(tmpdir(), "eou3e-11-reason-cleared.png") });
  await expectAccessible(page, "replace confirm");
  await shot(page, "02-replace-confirm");
  await dialog.getByTestId("replace-confirm").click();
  await expect(page.getByTestId("import-done")).toContainText("Replaced the project");
  await expect(page.getByTestId("import-done")).toContainText("saved in the version history");

  // The project now holds the file's content: no sampling plan.
  const after = await exportProject(page);
  expect(JSON.parse(after.text).sampling.plans).toHaveLength(0);
  expect(JSON.parse(after.text).changeLog.some((c: { action: string; detail: string }) => c.action === "project_replace" && c.detail.includes("Corrected file"))).toBe(true);

  // Nothing is lost: the state before is a saved version, and a copy of it has the plans again.
  await page.evaluate(() => (window.location.hash = "#/versions"));
  const row = page.getByTestId("version-table").locator("tr", { hasText: "Saved before the project was replaced" });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: /Open read-only/ }).click();
  await expect(page.getByTestId("version-banner")).toBeVisible();
  const [copy] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Copy this version as a new project" }).click()]);
  const restored = JSON.parse(readFileSync((await copy.path()) as string, "utf8"));
  expect(restored.sampling.plans).toHaveLength(plans);
  expect(restored.mbr.records).toHaveLength(project.mbr.records.length);
});

test("a file that cannot be opened says why in plain words", async ({ page }) => {
  await openHomeWithDemo(page);
  const original = await exportProject(page);
  const text = (name: string, body: string) => ({ name, mimeType: "application/json", buffer: Buffer.from(body) });
  const error = page.getByTestId("import-error");

  await importInput(page).setInputFiles(text("notes.json", "this is not json"));
  await expect(error).toHaveText("This is not a Cascade project file");
  await importInput(page).setInputFiles(text("other.json", JSON.stringify({ title: "something else" })));
  await expect(error).toHaveText("This is not a Cascade project file");

  const newer = JSON.parse(original.text);
  newer.schemaVersion = "9.0.0";
  await importInput(page).setInputFiles(text("newer.json", JSON.stringify(newer)));
  await expect(error).toHaveText("This file comes from a newer version of Cascade. Update the site to open it");

  const broken = JSON.parse(original.text);
  broken.sampling.plans[0].points = "not a list";
  delete broken.meta.title;
  await importInput(page).setInputFiles(text("broken.json", JSON.stringify(broken)));
  await expect(error).toContainText("part of it is not valid, so nothing was imported");
  await expect(error).toContainText("Problems found:");
  const said = (await error.textContent()) ?? "";
  for (const word of ["schemaVersion", "validation", "ZodError", "undefined", "Expected", "Required"]) expect(said).not.toContain(word);
  await expect(page.getByTestId("import-choice")).toHaveCount(0);
  await expectAccessible(page, "import error");
  await shot(page, "03-error-messages");
  // The project that was open is untouched.
  await expect(page.getByTestId("open-project")).toBeVisible();
});

test("a sampling plan is exported on its own, says what the file holds, and is added to the project on import", async ({ page }) => {
  test.setTimeout(180_000);
  await openHomeWithDemo(page);
  const whole = JSON.parse((await exportProject(page)).text);
  const before = whole.sampling.plans.length as number;
  expect(before).toBeGreaterThan(0);

  await goTo(page, "Sampling plan");
  await page.getByTestId("plan-list").getByRole("link").first().click();
  await expect(page.getByTestId("export-menu-button")).toBeVisible();
  await page.getByTestId("export-menu-button").click();
  const item = page.getByRole("menuitem", { name: "Download this sampling plan as a file (JSON)" });
  await expect(item).toBeVisible();
  await expectAccessible(page, "per-document export menu");
  await shot(page, "04-document-export-menu");
  const [download] = await Promise.all([page.waitForEvent("download"), item.click()]);
  const file = JSON.parse(readFileSync((await download.path()) as string, "utf8"));
  expect(file.fileKind).toBe("document");
  expect(file.docType).toBe("sampling");
  await expect(page.getByTestId("doc-file-export-note")).toContainText("Exported");
  await expect(page.getByTestId("doc-file-export-note")).toContainText("holds one sampling plan");
  await expect(page.getByTestId("doc-file-export-note")).toContainText("does not hold the rest of the project");

  // Import it into the project: the page says what the file holds, nothing is preselected, adding makes one more plan.
  await page.evaluate(() => (window.location.hash = "#/"));
  await importInput(page).setInputFiles((await download.path()) as string);
  await expect(page.getByTestId("import-file-holds")).toContainText("holds one sampling plan");
  for (const id of ["import-choice-add", "import-choice-replace", "import-choice-new"]) await expect(page.getByTestId(id)).not.toBeChecked();
  await page.getByTestId("import-choice-add").check();
  await page.getByTestId("import-target").selectOption({ index: 1 });
  await expect(page.getByTestId("import-what-changes")).toContainText("will be added");
  await shot(page, "05-document-import");
  await expectAccessible(page, "single-document import");
  await page.getByTestId("import-go").click();
  await expect(page.getByTestId("import-done")).toContainText("Added");

  const after = JSON.parse((await exportProject(page)).text);
  expect(after.sampling.plans).toHaveLength(before + 1);
  // The plan's links stay valid (same project), so nothing is reported as not linked for it.
  await expect(page.getByTestId("import-not-linked")).toHaveCount(0);
});

test("an excipient assessment is exported on its own, says what the file holds, and is added to the project on import (arch 3)", async ({ page }) => {
  test.setTimeout(180_000);
  await openHomeWithDemo(page);
  const whole = JSON.parse((await exportProject(page)).text);
  const before = whole.excipients.assessments.length as number;
  expect(before, "the demo has an excipient assessment").toBeGreaterThan(0);

  await goTo(page, "Excipient assessment");
  await page.getByTestId("ex-list-link").first().click();
  await expect(page.getByTestId("export-menu-button")).toBeVisible();
  await page.getByTestId("export-menu-button").click();
  const item = page.getByRole("menuitem", { name: "Download this excipient assessment as a file (JSON)" });
  await expect(item).toBeVisible();
  await expectAccessible(page, "excipient export menu");
  await shot(page, "06-excipient-export-menu");
  const [download] = await Promise.all([page.waitForEvent("download"), item.click()]);
  const file = JSON.parse(readFileSync((await download.path()) as string, "utf8"));
  expect(file.fileKind).toBe("document");
  expect(file.docType).toBe("excipient");
  await expect(page.getByTestId("doc-file-export-note")).toContainText("holds one excipient assessment");
  await expect(page.getByTestId("doc-file-export-note")).toContainText("does not hold the rest of the project");

  await page.evaluate(() => (window.location.hash = "#/"));
  await importInput(page).setInputFiles((await download.path()) as string);
  await expect(page.getByTestId("import-file-holds")).toContainText("holds one excipient assessment");
  for (const id of ["import-choice-add", "import-choice-replace", "import-choice-new"]) await expect(page.getByTestId(id)).not.toBeChecked();
  await expect(page.getByTestId("import-go")).toHaveCount(0);
  await shot(page, "07-excipient-import-nothing-chosen");
  await page.getByTestId("import-choice-add").check();
  await page.getByTestId("import-target").selectOption({ index: 1 });
  await expect(page.getByTestId("import-what-changes")).toContainText("will be added");
  await shot(page, "08-excipient-import-chosen");
  await expectAccessible(page, "excipient single-document import");
  await page.getByTestId("import-go").click();
  await expect(page.getByTestId("import-done")).toContainText("Added excipient assessment");

  const after = JSON.parse((await exportProject(page)).text);
  expect(after.excipients.assessments).toHaveLength(before + 1);
});
