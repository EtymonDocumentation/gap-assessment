// Ease-of-use pass 3, job E, on the server: My files messages and path line (rows 15, 16, 17), the password hint (row 23), the auto-delete
// buttons and wording (row 30), and a full page load that stays signed in (row 32).
// Fictional data only. Screenshots go to %TEMP%\eou3e-NN-<name>.png.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, expectAccessible, expectNoHorizontalScroll, expectSignedInAs, go, newAccount, signUp, test } from "./helpers";

type Page = import("@playwright/test").Page;

const shot = (name: string) => join(tmpdir(), `eou3e-${name}.png`);
const desktopOnly = (info: { project: { name: string } }) => info.project.name === "desktop";

async function open(page: Page): Promise<void> {
  await go(page, "#/myfiles");
  await expect(page.getByRole("heading", { level: 1, name: "My files" })).toBeVisible();
}

test("row 15: uploading several files says how many and names them all; a long list is shortened", async ({ page }, info) => {
  await signUp(page, newAccount("eou3e-batch"));
  await open(page);
  const note = page.getByRole("status").filter({ hasText: /uploaded/ });
  await page.getByLabel("Files to upload").setInputFiles(
    ["a-notes.txt", "b-notes.txt", "c-notes.txt"].map((name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("fictional") })),
  );
  await expect(note).toContainText("3 files uploaded: a-notes.txt, b-notes.txt, c-notes.txt.");
  await expect(page.getByRole("rowheader", { name: "c-notes.txt" })).toBeVisible();
  // Seven files: the first five are named, the rest are counted.
  await page.getByLabel("Files to upload").setInputFiles(
    ["f1.txt", "f2.txt", "f3.txt", "f4.txt", "f5.txt", "f6.txt", "f7.txt"].map((name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("fictional") })),
  );
  await expect(note).toContainText("7 files uploaded: f1.txt, f2.txt, f3.txt, f4.txt, f5.txt and 2 more.");
  if (desktopOnly(info)) await page.screenshot({ path: shot("01-upload-batch"), fullPage: true });
});

test("row 16: any file type is stored, and the page says when the site cannot preview it; an old error never sits beside a later success", async ({ page }, info) => {
  test.setTimeout(120_000);
  await signUp(page, newAccount("eou3e-messages"));
  await open(page);
  // A file over the limit (50 MB on this test server) is refused before it is sent, with a message and a Dismiss.
  const big = join(mkdtempSync(join(tmpdir(), "eou3e-big-")), "big.bin");
  writeFileSync(big, Buffer.alloc(51 * 1024 * 1024));
  await page.getByLabel("Files to upload").setInputFiles(big);
  await expect(page.getByText("big.bin was not uploaded.")).toBeVisible();
  // An odd type is accepted, and the line says so plainly. Starting this upload clears the old error.
  await page.getByLabel("Files to upload").setInputFiles({ name: "odd.xyz", mimeType: "application/octet-stream", buffer: Buffer.from("fictional") });
  await expect(page.getByRole("status").filter({ hasText: "odd.xyz was uploaded." })).toContainText("Stored. The site can't preview this type.");
  await expect(page.getByText("big.bin was not uploaded.")).toHaveCount(0);
  await expect(page.getByRole("rowheader", { name: "odd.xyz" })).toBeVisible();
  if (desktopOnly(info)) await page.screenshot({ path: shot("02-no-preview"), fullPage: true });

  // The next action (rename) replaces the message of the last one.
  await page.getByRole("button", { name: "Rename odd.xyz" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename odd.xyz" });
  await dialog.getByLabel("File name").fill("odd-renamed.xyz");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Renamed to odd-renamed.xyz." })).toBeVisible();
  await expect(page.getByText("was uploaded.")).toHaveCount(0);
});

test("row 17: inside a folder a path line reads My files > the folder, and My files is the way back", async ({ page }, info) => {
  await signUp(page, newAccount("eou3e-path"));
  await open(page);
  await page.getByRole("button", { name: "New folder…" }).click();
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Folder name").fill("Tests");
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await page.getByRole("link", { name: "Tests" }).click();
  const path = page.getByRole("navigation", { name: "Folder path" });
  await expect(path).toBeVisible();
  await expect(path).toContainText("My files");
  await expect(path).toContainText("Tests");
  await expect(path.getByRole("link", { name: "My files" })).toBeVisible();
  // The path line sits at the top, right under the page title (before the drop zone), so it is seen without scrolling.
  const pathBox = (await path.boundingBox())!;
  const dropBox = (await page.getByTestId("dropzone").boundingBox())!;
  expect(pathBox.y, "the path line is above the drop zone").toBeLessThan(dropBox.y);
  await page.screenshot({ path: shot(info.project.name === "phone" ? "04-folder-path-390" : "03-folder-path"), fullPage: true });
  await expectAccessible(page, "my files in a folder");
  await expectNoHorizontalScroll(page, "my files in a folder");
  await path.getByRole("link", { name: "My files" }).click();
  await expect(page.getByRole("navigation", { name: "Folder path" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Tests" })).toBeVisible();
});

test("row 30: Turn auto-delete off is shown only while it is on; the heading and the column say what they mean", async ({ page }, info) => {
  await signUp(page, newAccount("eou3e-settings"));
  await open(page);
  const settings = page.locator("section[aria-labelledby=mf-settings-h]");
  // Off: there is nothing to turn off, so the button is the one that turns it on.
  await expect(settings.getByRole("button", { name: "Turn auto-delete off" })).toHaveCount(0);
  await expect(settings.getByRole("button", { name: "Turn auto-delete on" })).toBeVisible();
  await settings.getByLabel("Delete new files after (days)").fill("7");
  await settings.getByRole("button", { name: "Turn auto-delete on" }).click();
  await expect(settings.getByText("Auto-delete is on: new files are deleted 7 days after upload.")).toBeVisible();
  await expect(settings.getByRole("button", { name: "Turn auto-delete off" })).toBeVisible();
  if (desktopOnly(info)) await page.screenshot({ path: shot("10-auto-delete-on"), fullPage: true });
  await settings.getByRole("button", { name: "Turn auto-delete off" }).click();
  await expect(settings.getByText("Auto-delete is off: files stay until you delete them.")).toBeVisible();
  await expect(settings.getByRole("button", { name: "Turn auto-delete off" })).toHaveCount(0);
  await expect(page.getByText("Using My files on more than one computer")).toBeVisible();
  await expect(page.getByText("Moving a file between computers")).toHaveCount(0);
  await page.getByLabel("Files to upload").setInputFiles({ name: "from.txt", mimeType: "text/plain", buffer: Buffer.from("fictional") });
  await expect(page.getByRole("rowheader", { name: "from.txt" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Uploaded from" })).toBeAttached();
  await expectAccessible(page, "my files settings");
});

test("row 23: the sign-up page says what counts as too common before a password is typed", async ({ page }) => {
  await page.goto("./");
  const form = page.getByRole("form", { name: "Have an invite code? Create account" });
  await expect(form.locator("#password-rules")).toContainText("Too common means a well-known password");
  await expect(form.locator("#password-rules")).toContainText("with or without numbers on the end");
  await form.scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot("12-password-hint"), fullPage: true });
});

test("row 32: opening a deep address by a full page load keeps the account signed in (no 401 on /api/auth/me)", async ({ page, context }) => {
  test.setTimeout(120_000);
  const account = newAccount("eou3e-load");
  await signUp(page, account);
  const refused: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/auth/me") && r.status() === 401) refused.push(r.url());
  });
  // A full load of a deep address, as typing it into the address bar does.
  await page.goto("./#/myfiles");
  await expect(page.getByRole("heading", { level: 1, name: "My files" })).toBeVisible();
  await expectSignedInAs(page, account.displayName);
  // A second tab of the same browser (a new full load, no earlier page): still signed in.
  const second = await context.newPage();
  second.on("response", (r) => {
    if (r.url().includes("/api/auth/me") && r.status() === 401) refused.push(r.url());
  });
  await second.goto("./#/tbd");
  await expect(second.getByRole("heading", { level: 1 })).toBeVisible();
  await expectSignedInAs(second, account.displayName);
  await second.close();
  // And a reload of the deep address.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "My files" })).toBeVisible();
  await expectSignedInAs(page, account.displayName);
  expect(refused, "the session was never refused on a full page load").toEqual([]);
});
