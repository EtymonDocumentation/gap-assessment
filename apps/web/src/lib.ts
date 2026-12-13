import type { Category } from "@gap/engine";
import pkg from "../package.json";
import { fullRef, getEntry, type Project, type Severity } from "@gap/process-model";

export function download(filename: string, data: string | Uint8Array, type: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "1 row", "2 rows": a count with its noun in the right number (a first-time tester met "1 rows" and "1 activities"). */
export function countOf(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function slug(s: string): string {
  const full = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (full.length <= 60) return full;
  // Cut at a word boundary, so a long name never ends in half a word (ease-of-use pass 2, row 23). One very long word is still cut.
  const cut = full.slice(0, 60);
  const lastDash = full[60] === "-" ? 60 : cut.lastIndexOf("-");
  return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-$/, "");
}

/**
 * The start of every downloaded file's name: the project title in file-name-safe form (the id only when there is no title), so the
 * file names a person receives read like the project they know. Falls back to "project" if neither gives a usable letter or digit.
 */
export function projectFileStem(meta: { title: string; id: string }): string {
  return slug(meta.title) || slug(meta.id) || "project";
}

/**
 * The short, automatic name of a downloaded document file, without the extension: the document type, its ID, the version (when there is
 * one) and the date, for example "sampling-plan-spl-001-v2-2026-12-13" (EOU3 row 27: names built from the whole project title ran past 100
 * characters). The project title is left out on purpose; the title is inside the file. A saved version says "v2"; a working copy that is not
 * a saved version says "draft"; a project with no version history adds nothing.
 */
export function shortDocumentFileName(prefix: string, id: string, versionLabel: string, extra: string[] = []): string {
  const version = /^v\d+(\.\d+)*$/.test(versionLabel) ? versionLabel : versionLabel ? "draft" : "";
  return [prefix, slug(id), version, ...extra, today()].filter(Boolean).join("-");
}

/** Version of this web app (package.json); written into the generator field of a TRD seed. */
export const APP_VERSION: string = pkg.version;

export const SEVERITY_TEXT: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low", none: "None" };

/** Side badges. The source text follows the stage wording (StageWording.sourceSideText). */
export function sideText(w: { sourceSideText: string }): Record<"source" | "target" | "shared", string> {
  return { source: w.sourceSideText, target: "RU — planned state", shared: "Scoping (shared)" };
}

export type UnitSide = "source" | "target";

/** "Sending unit (SU)" / "Receiving unit (RU)". */
export const SIDE_FULL: Record<UnitSide, string> = { source: "Sending unit (SU)", target: "Receiving unit (RU)" };
/** "SU" / "RU". */
export const SIDE_SHORT: Record<UnitSide, string> = { source: "SU", target: "RU" };

/** The site and line recorded in scoping for a side ("Site North (fictional), Line 2"), or "" when neither is established yet. */
export function siteLine(project: Project, side: UnitSide): string {
  const text = (field: string): string => {
    const e = getEntry(project, fullRef(side, `site.${field}`));
    return e && e.status === "established" && typeof e.value === "string" ? e.value.trim() : "";
  };
  return [text("name"), text("line")].filter(Boolean).join(", ");
}

/**
 * Full description of one side: the side name, the site and line from scoping when known, and the stage-aware state wording.
 * "Sending unit (SU) — Site North (fictional), Line 2 · validated state".
 */
export function sideDescription(project: Project, side: UnitSide, w: { sourceValidated: boolean }): string {
  const state = side === "target" ? "planned state" : w.sourceValidated ? "validated state" : "current state";
  const site = siteLine(project, side);
  return `${SIDE_FULL[side]}${site ? ` — ${site}` : ""} · ${state}`;
}

/** Short category labels. The keys never change; only the two range labels follow the source stage. */
export function categoryShort(validated: boolean): Record<Category, string> {
  const word = validated ? "validated" : "SU";
  return {
    equivalent: "Equivalent",
    within_validated_range: `Within ${word} range`,
    outside_validated_range: `Outside ${word} range`,
    different_principle: "Different principle",
    scale_change: "Scale change",
    new_requirement: "New requirement",
    removed_element: "Removed element",
    information_required: "Information required",
  };
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The four kinds of Word document, as the user sees them. A first-time tester asked whose look and whose headings ("Their look", "Map to
 * their headings"): they are those of a template the user keeps in the Library (Templates), so the labels say "a template's".
 */
export const MODE_LABEL = {
  builtin: "Built-in default",
  their_look: "A template's look",
  mapped: "A template's headings",
  tags: "Placeholder tags",
} as const;

export const MODE_HELP = {
  builtin: "The tool's own clean layout. No template needed.",
  their_look: "Our sections, written in the fonts, styles, header, footer and page setup of one of your templates.",
  mapped: "Our content placed under the headings of one of your templates. You choose which content goes under which heading. Your cover, headers, footers and styles are kept.",
  tags: "One of your templates with placeholder tags such as {program}. The tool fills them in.",
} as const;

export const FORMAT_LABEL = {
  markdown: "Markdown",
  html: "HTML",
  docx: "Word",
  "trd-seed-json": "TRD seed (JSON)",
  "trd-outline-docx": "TRD outline (Word)",
  "trd-outline-html": "TRD outline (HTML)",
  "sampling-plan-docx": "Sampling plan (Word)",
  "sampling-plan-html": "Sampling plan (HTML)",
  "sampling-cmo-instructions-docx": "CMO reporting instructions (Word)",
  "sampling-cmo-instructions-html": "CMO reporting instructions (HTML)",
  "sampling-bom-docx": "Sampling bill of materials (Word)",
  "sampling-bom-html": "Sampling bill of materials (HTML)",
  "risk-assessment-docx": "Risk assessment (Word)",
  "risk-assessment-html": "Risk assessment (HTML)",
  "trd-docx": "TRD (Word)",
  "trd-html": "TRD (HTML)",
  "trd-evidence-docx": "TRD evidence record (Word)",
  "trd-evidence-html": "TRD evidence record (HTML)",
  "mbr-docx": "Batch record (Word)",
  "mbr-html": "Batch record (HTML)",
  "excipient-docx": "Excipient assessment (Word)",
  "excipient-html": "Excipient assessment (HTML)",
  "excipient-markdown": "Excipient assessment (Markdown)",
} as const;

/** First 12 characters of a SHA-256 value, for tables. The full value goes in a title or an expandable. */
export function shortHash(h: string): string {
  return h.slice(0, 12);
}

/** "2026-10-20 14:05" (local time) from an ISO timestamp. */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
