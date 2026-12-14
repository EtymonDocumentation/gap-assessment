import { expect, type Page } from "@playwright/test";
// The product module has no imports of its own, so the specs read the very words the app and the documents are built from.
import {
  NOTICE_DOCUMENT,
  NOTICE_FOOTER,
  NOTICE_STRIP,
  NOTICE_STRIP_PHONE,
  PRODUCT_NAME,
  PRODUCT_SUBTITLE,
  STORAGE_PHRASE_BROWSER,
  STORAGE_PHRASE_SERVER,
} from "../../../packages/engine/src/project/product";

export { NOTICE_DOCUMENT, NOTICE_FOOTER, NOTICE_STRIP, NOTICE_STRIP_PHONE, PRODUCT_NAME, PRODUCT_SUBTITLE, STORAGE_PHRASE_BROWSER, STORAGE_PHRASE_SERVER };

/** The width (px) up to which the app uses its phone layout: PHONE_WIDTH in src/viewport.ts. */
export const PHONE_MAX_WIDTH = 700;

/** True when the page is at a phone width: the menu is one button, the notice strip is the short one, the chain strip is one line. */
export function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) <= PHONE_MAX_WIDTH;
}

/**
 * The notice strip is on screen with the wording for this width (the long form with a storage phrase on a wide screen, the three-fact
 * short form on a phone). `storage` is the phrase that follows on a wide screen ("Data stays in this browser.").
 */
export async function expectNotice(page: Page, storage?: string): Promise<void> {
  const strip = page.getByTestId("notice-strip");
  await expect(strip).toBeVisible();
  await expect(strip).toContainText(isPhone(page) ? NOTICE_STRIP_PHONE : NOTICE_STRIP);
  if (storage && !isPhone(page)) await expect(strip).toContainText(storage);
}

/** Chooses a colour theme in the header's theme menu, then closes the menu (Escape sends focus back to the theme button). */
export async function setTheme(page: Page, theme: "System" | "Light" | "Dark"): Promise<void> {
  await page.getByRole("button", { name: /^Colour theme/ }).click();
  await page.getByRole("radio", { name: theme, exact: true }).check();
  await page.keyboard.press("Escape");
}

/** The six gap assessment pages. They live in the step bar (and its Back / Next buttons), not in the top menu. */
const STEP_PATHS: Record<string, string> = {
  Scope: "/scope",
  Interview: "/interview",
  "Side by side": "/compare",
  "Gap register": "/register",
  Validation: "/validation",
  Document: "/document",
};

/**
 * Version history and the Change log are not in the menu (EOU-36): they belong to the open project and are reached from the header's version chip
 * and from the project's panel on Home. A spec that only needs the page opens it by address, like the six gap steps.
 */
const PROJECT_PATHS: Record<string, string> = { "Version history": "/versions", "Change log": "/changes" };

/**
 * Opens a page by its menu name, whatever the layout: a top link (Home, Gap assessment, My files), a link inside the Documents or Library
 * drop-down, or on a phone inside the Menu panel. The six step pages are reached by address, because the step bar is only a compact line
 * on a phone; the step bar itself is covered in nav.spec.ts.
 */
export async function goTo(page: Page, label: string): Promise<void> {
  const stepPath = STEP_PATHS[label] ?? PROJECT_PATHS[label];
  if (stepPath) {
    await page.evaluate((h) => (window.location.hash = h), stepPath);
    return;
  }
  const name = label === "Project" ? "Home" : label;
  const nav = page.getByRole("navigation", { name: "Main" });
  const link = nav.getByRole("link", { name, exact: true });
  const menu = nav.getByRole("button", { name: /^Menu/ });
  if (await menu.isVisible()) {
    if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
  } else if (!(await link.isVisible())) {
    for (const group of ["Documents", "Library"]) {
      const button = nav.getByRole("button", { name: new RegExp(`^${group}`) });
      await button.click();
      if (await link.isVisible()) break;
      await button.click();
    }
  }
  await expect(link).toBeVisible();
  await link.click();
}

/** Asserts a module's entry is absent from the whole menu (every drop-down opened, or the phone Menu panel), not just hidden because a drop-down is closed. */
export async function expectNoMenuEntry(page: Page, label: string): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Main" });
  const menu = nav.getByRole("button", { name: /^Menu/ });
  if (await menu.isVisible()) {
    await menu.click();
  } else {
    for (const group of ["Documents", "Library"]) await nav.getByRole("button", { name: new RegExp(`^${group}`) }).click();
  }
  await expect(nav.getByRole("link", { name: label, exact: true })).toHaveCount(0);
}

/** The breadcrumb at the top of a page ("Project name > Area > Page"): earlier parts are links, the last part is plain text. */
export const breadcrumb = (page: Page) => page.getByRole("navigation", { name: "Breadcrumb" });

/**
 * Opens the page's "About this page" panel and returns it. The panel is closed on every visit (it holds the page's explanation and its
 * picture, which would otherwise push the work down), so a spec that reads the explanation opens it first.
 */
export async function openAbout(page: Page) {
  const toggle = page.getByTestId("about-toggle");
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const panel = page.getByTestId("about-panel");
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * Opens the "More ways to start" fold on Home (EOU-01): the demos, "start with one document" and the uploads sit in it, closed at first, under the one
 * big "Start a new project". Safe to call when it is already open, or when the page has no such fold.
 */
export async function openMoreWays(page: Page): Promise<void> {
  const fold = page.getByTestId("more-ways").first();
  if ((await fold.count()) === 0) return;
  if ((await fold.getAttribute("open")) === null) await fold.locator("summary").click();
  await expect(fold).toHaveAttribute("open", "");
}

/** Opens the Interview's "More" panel (entry order, saved answers, progress map; EOU-07). Closed at first; safe to call when it is already open. */
export async function openInterviewMore(page: Page): Promise<void> {
  const button = page.getByTestId("interview-more");
  await expect(button).toBeVisible();
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
}

/** The two fictional demos on Home: the name on their buttons, messages and the project title. */
export const DEMO_NAMES = { arx: "ARX-217 vials", syr: "SYR-305 syringe", mid: "SYR-305 mid-transfer" } as const;

/**
 * Opens one of the demos from Home and waits until it is open. The demo builds away from the page, so the click returns long before the
 * project exists; "Demo opened: <name>" on Home is the sign it is ready. The vial demo used to land on the Gap register: a spec that goes on
 * from there passes `then: "#/register"`.
 */
export async function openDemo(page: Page, which: keyof typeof DEMO_NAMES = "arx", then?: string): Promise<void> {
  const name = DEMO_NAMES[which];
  const button = page.getByRole("button", { name: `Open demo: ${name}` });
  // Wait until Home has drawn the fold (or the button itself) before asking whether the fold is there. openMoreWays looks once without
  // waiting, so on a busy machine it looked before Home was drawn, left the fold closed, and the click below then waited the whole test
  // time for a button hidden inside it. This was behind many "passes alone, fails in the full run" results.
  await expect(page.getByTestId("more-ways").or(button).first()).toBeAttached({ timeout: 30_000 });
  await openMoreWays(page);
  await button.click();
  // A demo already in My projects is reopened instead of copied again; the note then adds "This is the copy you already had".
  await expect(page.getByTestId("demo-opened")).toHaveText(new RegExp(`^Demo opened: ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\.|$)`), { timeout: 90_000 });
  if (then) await page.evaluate((h) => (window.location.hash = h), then);
}

/** Ticks one kind of Word document. The kinds that use the person's own template sit behind "Use my own template" until chosen. */
export async function checkWordKind(scope: import("@playwright/test").Page | import("@playwright/test").Locator, name: RegExp | string) {
  const radio = scope.getByRole("radio", { name }).first();
  if (!(await radio.isVisible())) await scope.getByRole("button", { name: "Use my own template" }).first().click();
  await radio.check();
}

/** The sampling plan keeps its Word and HTML downloads (and their previews) on the Downloads tab; opens it. */
export async function openDownloads(page: Page): Promise<void> {
  await page.getByTestId("tab-downloads").click();
}

/**
 * The sampling plan's Overview keeps its one-time set-up cards (details, steps, figure details, batches, design, method) in one "Plan set-up"
 * fold. It starts folded once the plan has steps and batches (every demo plan does), so a spec that touches one of those cards opens it first.
 * Safe to call when it is already open; it stays open when the tab is switched.
 */
export async function openPlanSetup(page: Page): Promise<void> {
  await page.getByTestId("tab-overview").click();
  const fold = page.getByTestId("plan-setup");
  await expect(fold).toBeVisible();
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await page.getByTestId("plan-setup-toggle").click();
  await expect(fold).toHaveAttribute("open", "");
}