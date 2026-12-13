// Shared by the M15 e2e specs (job 2, job 3A, 3B, 4): a fictional Word template made from scratch (no client file), added to the library through the
// Templates page, and the TRD's Word download read back. One copy, so a change to the fictional template reaches every spec that uses it.
import { expect, type Download, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { buildSampleHeadingsTemplate, SAMPLE_HEADINGS } from "../../../packages/docx/src/sample-headings";

// The fictional template: "Harbourlight SOP (fictional)". One copy of the file and its headings lives in the Word package (packages/docx/src/sample-headings.ts),
// which is also what the "Add a sample template (fictional)" button adds, so the tests use exactly what a visitor gets. Headings 5, 6 and 7
// ("Distribution list", "Training records", "Site notes") have no counterpart in a TRD; "Site notes" keeps the template's own text.
export const HEADINGS: Array<[string, string]> = SAMPLE_HEADINGS.map(([h, t]) => [h, t]);

/** The fictional Word file (or one with other headings, for a test that needs them). */
export function buildTemplate(headings: Array<[string, string]> = HEADINGS): Buffer {
  return Buffer.from(buildSampleHeadingsTemplate(headings));
}

/** The demo has open TBD values, so a download asks first; this test wants the file, so it answers "Download anyway". */
export async function confirmTbd(page: Page): Promise<void> {
  const anyway = page.getByRole("button", { name: "Download anyway" });
  if (await anyway.waitFor({ timeout: 1500 }).then(() => true, () => false)) await anyway.click();
}

/**
 * Sections with no heading in the template: the download waits until each has a choice ("end", "nearest" or "out"). This answers every one of
 * them the same way, one radio at a time, and does nothing when there are none (or when they were chosen before).
 */
export async function chooseUnplaced(page: Page, choice: "end" | "nearest" | "out" = "end"): Promise<void> {
  // The panel loads its checks a moment after the tab opens: wait until the button is usable or the questions are there.
  const button = page.getByTestId("trd-download-word");
  const first = page.locator('input[type="radio"][data-testid*="-unplaced-"]').first();
  await expect(async () => {
    expect((await button.isEnabled()) || (await first.count()) > 0).toBe(true);
  }).toPass({ timeout: 15_000 });
  const radios = page.locator(`input[type="radio"][data-testid*="-unplaced-"][data-testid$="-${choice}"]`);
  const n = await radios.count();
  for (let i = 0; i < n; i++) await radios.nth(i).check();
}

export async function downloadWord(page: Page, choice: "end" | "nearest" | "out" = "end"): Promise<Buffer> {
  await chooseUnplaced(page, choice);
  const [dl] = (await Promise.all([page.waitForEvent("download"), page.getByTestId("trd-download-word").click().then(() => confirmTbd(page))])) as [Download, void];
  return readFile(await dl.path());
}

export async function addTemplate(page: Page, headings?: Array<[string, string]>) {
  await page.evaluate(() => (window.location.hash = "#/templates"));
  await expect(page.getByRole("heading", { level: 1, name: "Templates" })).toBeVisible();
  await page.getByLabel(/^Template file/).setInputFiles({ name: "harbourlight-sop.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: buildTemplate(headings) });
  const form = page.getByRole("form", { name: /^Add harbourlight-sop\.docx/ });
  await form.getByLabel("Name").fill("Harbourlight SOP (fictional)");
  await form.getByLabel(/^Version/).fill("1");
  await form.getByRole("button", { name: "Add to library" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Library (1)" })).toBeVisible();
}
