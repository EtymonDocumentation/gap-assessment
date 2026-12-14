import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** The WCAG 2.2 AA rule sets every accessibility check in the e2e specs runs (the product rule: axe clean at AA). */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

type Violation = { id: string; impact?: string | null; nodes: { target: unknown[] }[] };

const describe = (violations: Violation[]) => violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
const seriousOnly = (violations: Violation[]) => violations.filter((v) => v.impact === "serious" || v.impact === "critical");

/** axe finds nothing serious or critical on the page as it is now. `label` names the page or state in the failure message. */
export async function expectAccessible(page: Page, label: string): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(describe(seriousOnly(result.violations as Violation[])), label).toEqual([]);
}

/** The stricter form: axe finds nothing at all, whatever the impact (minor and moderate included). */
export async function expectNoAxeViolations(page: Page, label = "axe"): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(describe(result.violations as Violation[]), label).toEqual([]);
}

/** Serious or critical findings only, limited to the part of the page under `selector` (a dialog, a card). */
export async function expectAccessibleIn(page: Page, selector: string): Promise<void> {
  const result = await new AxeBuilder({ page }).include(selector).withTags(TAGS).analyze();
  expect(describe(seriousOnly(result.violations as Violation[])), `axe in ${selector}`).toEqual([]);
}

/** Serious or critical findings in the light AND the dark colour scheme; leaves the page in light. */
export async function expectAccessibleBothSchemes(page: Page, label: string): Promise<void> {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(describe(seriousOnly(result.violations as Violation[])), `${label} (${scheme})`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** No finding of any impact, in the light AND the dark colour scheme; leaves the page in light. */
export async function expectNoAxeViolationsBothSchemes(page: Page, label: string): Promise<void> {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(describe(result.violations as Violation[]), `${label}, ${scheme}`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
}
