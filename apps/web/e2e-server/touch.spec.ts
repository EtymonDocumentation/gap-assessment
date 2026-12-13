// Ease-of-use pass 3, job F (EOU3 row 22): My files, the one page that needs the server, has no control under 24 x 24 px (WCAG 2.2 AA 2.5.8)
// at 390 and 1280 px, with a folder and two files in the table. The 44 px target on a phone is reported, not enforced.
import { expect, go, newAccount, signUp, test } from "./helpers";
import { measureTouch, summarise } from "../e2e/touch-helper";

test("My files: every control is at least 24 x 24 px at 390 and 1280 px", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "measured once, at its own widths");
  await signUp(page, newAccount("myfiles-touch"));
  await go(page, "#/myfiles");
  await expect(page.getByRole("heading", { level: 1, name: "My files" })).toBeVisible();
  await page.getByLabel("Files to upload").setInputFiles([
    { name: "notes-a.txt", mimeType: "text/plain", buffer: Buffer.from("alpha fictional notes") },
    { name: "notes-b.txt", mimeType: "text/plain", buffer: Buffer.from("bravo fictional notes") },
  ]);
  await expect(page.getByRole("rowheader", { name: "notes-b.txt" })).toBeVisible();
  await page.getByRole("button", { name: /^New folder/ }).click();
  await page.getByRole("dialog", { name: "New folder" }).getByLabel("Folder name").fill("Batch records");
  await page.getByRole("dialog", { name: "New folder" }).getByRole("button", { name: "Create folder" }).click();
  await expect(page.getByRole("link", { name: "Batch records" })).toBeVisible();

  const failures: string[] = [];
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const r = await measureTouch(page);
    console.log(`My files @${width}: ${r.total} controls, ${r.under24.length} under 24 px, ${r.under44.length} under 44 px (${summarise(r.under44).join("; ")})`);
    if (r.under24.length) failures.push(`@${width}: ${summarise(r.under24).join("; ")}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `scrolls sideways at ${width}`).toBeLessThanOrEqual(0);
  }
  expect(failures, "controls under 24 x 24 px").toEqual([]);
});
