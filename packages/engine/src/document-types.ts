/** The document model: the blocks, sections, cover and control facts every renderer draws. Types only, so the builders and helpers can use them without importing document.ts (breaks the document <-> review <-> version-stamp cycle). */
export type Block =
  | { type: "paragraph"; text: string }
  /** `level` 2 is a heading one step below the usual sub-heading (a numbered sub-sub-section such as "5.7.1 Filling"); 3 is one more below (only the TRD in the order of a template: a piece placed with others under one heading). */
  | { type: "heading"; text: string; level?: 2 | 3 }
  | { type: "list"; items: string[] }
  /** Text with bold and unfilled-blank runs (the TRD process descriptions). `style` "note" is drawn as a note. */
  | { type: "rich"; style: "paragraph" | "note"; runs: Run[] }
  /** A list of rich items: bullets, or lettered sub-steps (a., b., c.). */
  | { type: "rich-list"; style: "bullet" | "letter"; items: Run[][] }
  /**
   * `weights` (optional, one per column) are the preferred relative column widths of a table whose long text sits in one column. Word and
   * HTML follow them (Word still gives every column room for its longest word); renderers that cannot size columns ignore them.
   *
   * `cellRuns` (optional, parallel to `rows`) holds the rich runs of a cell that contains an open blank, so the HTML and Word exports can
   * highlight it like an open blank in a paragraph. The cell's text in `rows` is the same words (the label in square brackets), so
   * markdown and every renderer that ignores `cellRuns` still show the gap. A cell without an open blank has no entry.
   * `emptyText` (optional) is what a table with no rows says in place of the default "None.".
   */
  | { type: "table"; columns: string[]; rows: string[][]; caption?: string; weights?: number[]; cellRuns?: (Run[] | undefined)[][]; emptyText?: string }
  | { type: "note"; text: string }
  | FigureBlock
  | PictureBlock;

/**
 * A run of rich text. `open` marks a blank nobody has filled: its text is the label in square brackets, so the gap is visible in
 * plain text as well as in the highlight (a colour is never the only cue).
 */
export interface Run {
  text: string;
  bold?: boolean;
  open?: boolean;
}

/**
 * A drawn figure (the PPQ flow figure of a sampling plan). It carries the SVG of every page, already laid out at printed landscape
 * size in points, so the screen, the HTML export and the Word export show the same drawing. `alt` is the plain-text description
 * used where a picture cannot be shown (alt text, the markdown export) and `hoursNotGiven` is listed under the picture.
 */
export interface FigureBlock {
  type: "figure";
  number: number;
  /** Caption words after "Figure N: ". */
  caption: string;
  alt: string;
  pages: { svg: string; width: number; height: number }[];
  hoursNotGiven: string[];
  /** How each sample is taken, in words (only for samples whose plan point states it); listed under the picture. */
  methodNote?: string;
}

/**
 * A picture the author attached to a figure of a TRD write-up (PNG or JPEG), numbered through the document. Unlike FigureBlock (a
 * drawing made by the tool) it carries the author's own file as base64 plus its pixel size, so every renderer can keep the aspect
 * ratio without decoding it. `alt` is what a screen reader says; `caption` is printed under the picture after "Figure N.".
 */
export interface PictureBlock {
  type: "picture";
  number: number;
  caption: string;
  alt: string;
  mime: "image/png" | "image/jpeg";
  /** The file's bytes as base64, without a "data:" prefix. */
  data: string;
  width: number;
  height: number;
}

export interface DocSection {
  id: string;
  /** "1", "2", ... for sections; "A", "B", ... for appendices. */
  number: string;
  appendix?: boolean;
  title: string;
  /** The title is the whole heading: renderers print it without "N." before it (the TRD in the order of a template: the person's own numbers are in the title). */
  exactTitle?: boolean;
  blocks: Block[];
}

/** One named role of the document control page. A missing name or date stays a visible placeholder. */
export interface DocControlPerson {
  /** The role as the team wrote it, for example "Author (MSAT, receiving unit)". */
  role: string;
  name?: string;
  date?: string;
}

export interface DocControl {
  /** The document's own reference (for example the number the quality system gave it). */
  documentId?: string;
  version?: string;
  people: DocControlPerson[];
}

export interface DocCover {
  /** Program or product code, e.g. "ARX-217". */
  program: string;
  /** Modality, dosage form and presentation joined with ", ". */
  product: string;
  /** Site name and line, as in the document header. */
  sourceSite: string;
  targetSite: string;
  /**
   * Stage label per side. `targetStage` is the PROJECT stage (the receiving site's next batches), "[not established]" when empty; `sourceStage`
   * is the sending-site stage and is empty for a document that does not describe the sending site.
   */
  sourceStage: string;
  targetStage: string;
  /** The project stage in its short form ("PPQ", or "not set"): the Word page header and the screen preview repeat it. */
  stageShort: string;
  /**
   * Which version of the project the document was made from (see version-stamp.ts). Optional: the builders do not know it (the page adds it
   * with stampDocument), and a document without it prints "[no version history]" on the cover.
   */
  version?: VersionStamp;
}

/** The version a document states about itself: the cover row, the short label for page headers and tags, and the day it was saved. */
export interface VersionStamp {
  /** The cover row, e.g. "v2 (saved 2026-11-04), project stage Clinical". */
  row: string;
  /** The page-header label, e.g. "v2" or "Working copy after v2.1"; empty when the project has no history. */
  label: string;
  /** The day the version was saved (YYYY-MM-DD); empty for a working copy with unsaved changes or no history. */
  saved: string;
}

export interface DocModel {
  title: string;
  banner: string;
  status: string;
  meta: [string, string][];
  /** Facts for renderers that draw a cover page (the built-in Word template). Values that are TBD read "[TBD]". */
  cover: DocCover;
  /**
   * Document control facts a document already holds (its own reference, version and named roles). Optional: the built-in Word look
   * fills its Document control page from it, so the page does not print "[to be assigned]" and empty rows for a document that has
   * the facts. Documents without it (the gap assessment) keep the placeholder page.
   */
  control?: DocControl;
  sections: DocSection[];
  /** How many TBD values the document lists as open items (also the "Marked TBD" line). Date-independent by design. */
  tbdCount: number;
}
