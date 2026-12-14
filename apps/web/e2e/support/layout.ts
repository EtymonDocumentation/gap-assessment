import { expect, type Page } from "@playwright/test";

/**
 * The page does not scroll sideways (no wider than the window; one pixel of rounding is allowed). The product rule is "no horizontal
 * scroll at 390 px"; a wide table scrolls inside its own region instead, so this checks the page, not the table.
 */
export async function expectNoSidewaysScroll(page: Page, label: string): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${label}: page scrolls sideways by ${over}px`).toBeLessThanOrEqual(1);
}

/** The same check with no rounding allowance at all (for the pages that were written to the exact pixel). */
export async function expectNoSidewaysScrollStrict(page: Page, label: string): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${label}: page scrolls sideways by ${over}px`).toBeLessThanOrEqual(0);
}

/** Strict, measured against the window width (a scroll bar counts) instead of the page's client width. */
export async function expectNoSidewaysScrollInner(page: Page, label: string): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, `${label}: page scrolls sideways by ${over}px`).toBeLessThanOrEqual(0);
}
