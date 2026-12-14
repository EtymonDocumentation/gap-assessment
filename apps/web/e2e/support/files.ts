import type { Download, Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

export interface Downloaded {
  file: string;
  bytes: Buffer;
}

/**
 * Runs `click`, waits for the download it starts and reads it. When the page first asks "Download anyway" (the open-items warning), that
 * button is pressed too: with `warning: "required"` the button must be there (the spec is about that warning), otherwise it is optional.
 */
export async function downloadAfter(page: Page, click: () => Promise<void>, warning: "optional" | "required" = "optional"): Promise<Downloaded> {
  const [dl] = (await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await click();
      const anyway = page.getByRole("button", { name: "Download anyway" });
      if (warning === "required") await anyway.click();
      else if (await anyway.isVisible().catch(() => false)) await anyway.click();
    })(),
  ])) as [Download, void];
  return { file: dl.suggestedFilename(), bytes: await readFile(await dl.path()) };
}

/** Clicks the button with this test id, then "Download anyway" if the warning shows, and returns the file. */
export const downloadByTestId = (page: Page, testId: string): Promise<Downloaded> => downloadAfter(page, () => page.getByTestId(testId).click());

/** The sampling plan's Downloads tab: opens it, clicks the button, and presses the (required) "Download anyway". */
export const downloadFromTab = (page: Page, testId: string): Promise<Downloaded> =>
  downloadAfter(
    page,
    async () => {
      await page.getByTestId("tab-downloads").click();
      await page.getByTestId(testId).click();
    },
    "required",
  );
