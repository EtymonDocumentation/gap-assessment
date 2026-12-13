// Tap-target measuring (ease-of-use pass 3, job F). One call measures every visible control on the page that is open now.
// WCAG 2.2 AA (2.5.8) needs 24 x 24 CSS px; the site aims for 44 x 44 on a phone. The visually-hidden file inputs behind the visible
// "Choose a file" buttons are left out: nobody taps them.
import type { Page } from "@playwright/test";

export interface TouchMiss {
  /** A short description of the control: tag, role or type, and its name or text. */
  what: string;
  width: number;
  height: number;
}

export interface TouchResult {
  total: number;
  under24: TouchMiss[];
  under44: TouchMiss[];
}

const SELECTOR = [
  "button",
  "a[href]",
  "select",
  "input:not([type=hidden])",
  "textarea",
  "summary",
  '[role="button"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="radio"]',
].join(",");

/**
 * Measures the clickable box of each visible control, with its label counted for checkboxes and radios (a wrapping or `for=` label is
 * part of the hit area). Everything runs inside one page.evaluate call so a page with hundreds of controls stays fast.
 */
export async function measureTouch(page: Page): Promise<TouchResult> {
  return page.evaluate((selector) => {
    const out: { what: string; width: number; height: number }[] = [];
    const seen = new Set<Element>();
    const visible = (el: Element) => {
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") return false;
      const r = el.getBoundingClientRect();
      // The skip link waits above the top edge until it is focused; nobody can tap it there.
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0;
    };
    const hiddenFile = (el: Element) => el instanceof HTMLInputElement && el.type === "file";
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (seen.has(el) || !visible(el) || hiddenFile(el)) continue;
      seen.add(el);
      // Inside a closed <details> the element has no box, so it was skipped above. A control that is only clipped by the page
      // (scrolled out of a table-scroll region) still has a box and is measured.
      let r = el.getBoundingClientRect();
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
        // The label is the hit area: a click anywhere on it toggles the box. Use the larger of the two boxes.
        const labels = Array.from(el.labels ?? []);
        for (const label of labels) {
          const lr = label.getBoundingClientRect();
          if (lr.width * lr.height > r.width * r.height) r = lr;
        }
      }
      const name =
        el.getAttribute("aria-label") ||
        (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40) ||
        el.getAttribute("data-testid") ||
        el.getAttribute("name") ||
        "";
      const kind = el instanceof HTMLInputElement ? `input[${el.type}]` : el.tagName.toLowerCase();
      const cls = (el.getAttribute("class") || "").split(/\s+/).filter(Boolean).slice(0, 2).join(".");
      // The nearest ancestor with a class says where the control lives, which is what a fix needs.
      const holder = el.parentElement?.closest("[class]");
      const where = holder ? `<${holder.tagName.toLowerCase()}.${(holder.getAttribute("class") || "").split(/\s+/)[0]}>` : "";
      out.push({ what: `${kind}${cls ? "." + cls : ""}${where} "${name}"`, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 });
    }
    return {
      total: out.length,
      under24: out.filter((m) => m.width < 23.5 || m.height < 23.5),
      under44: out.filter((m) => m.width < 43.5 || m.height < 43.5),
    };
  }, SELECTOR);
}

/** Groups misses by what they are, for a short readable list ("12 x input[checkbox] 18 x 18"). */
export function summarise(misses: TouchMiss[]): string[] {
  const groups = new Map<string, { n: number; w: number; h: number; sample: string }>();
  for (const m of misses) {
    const key = m.what.replace(/ ".*"$/, "");
    const g = groups.get(key) ?? { n: 0, w: Infinity, h: Infinity, sample: m.what.slice(key.length + 1) };
    g.n += 1;
    g.w = Math.min(g.w, m.width);
    g.h = Math.min(g.h, m.height);
    groups.set(key, g);
  }
  return Array.from(groups, ([k, g]) => `${g.n} x ${k} (smallest ${g.w} x ${g.h}, e.g. ${g.sample})`);
}
