/**
 * The document kinds: the one table of the documents (and document-like parts) of a project that the lists of the product run over.
 * What was a hand-written list in each place is now read from here:
 *  - the stage review lists (`ReviewDoc`, the review page's order, the words of its "Go to ..." link),
 *  - the version comparison tabs (`CompareDoc`),
 *  - the single-document files (`DocFileType`, how each document is named in plain words).
 * A new document type is one row (plus its schema and list accessor in the engine, see engine/doc-kinds.ts). The ids are stored in
 * review items and in document files, so they never change. The order of the rows is the order the lists show.
 */
export interface DocKindRow {
  readonly id: string;
  /** The name the menu, the stage review and the comparison tabs use for the document. */
  readonly name: string;
  /** What the document is called in a sentence, singular and plural ("a sampling plan", "2 sampling plans"); null for a part that is not a document. */
  readonly words: { readonly one: string; readonly many: string } | null;
  /** Where a stage review item points ("/trd") and the words of its "Go to ..." link; null when the stage review does not list this kind. */
  readonly review: { readonly link: string; readonly go: string } | null;
  /** True when the document can be exported on its own as a file and imported into a project. */
  readonly fileKind: boolean;
}

export const DOC_KINDS = [
  { id: "gap", name: "Gap assessment", words: { one: "gap assessment", many: "gap assessments" }, review: { link: "/validation", go: "Go to the gap assessment (validation page)" }, fileKind: true },
  { id: "trd", name: "TRD", words: { one: "technical requirements document (TRD)", many: "technical requirements documents (TRDs)" }, review: { link: "/trd", go: "Go to the TRD" }, fileKind: true },
  { id: "sampling", name: "Sampling plan", words: { one: "sampling plan", many: "sampling plans" }, review: { link: "/sampling", go: "Go to the sampling plan" }, fileKind: true },
  { id: "mbr", name: "Batch record", words: { one: "batch record", many: "batch records" }, review: { link: "/mbr", go: "Go to the batch record" }, fileKind: true },
  { id: "risk", name: "Risk", words: { one: "risk assessment", many: "risk assessments" }, review: { link: "/risk", go: "Go to the risk assessment" }, fileKind: true },
  { id: "excipient", name: "Excipient assessment", words: { one: "excipient assessment", many: "excipient assessments" }, review: { link: "/excipient", go: "Go to the excipient assessment" }, fileKind: true },
  { id: "areas", name: "Facility areas", words: null, review: null, fileKind: false },
] as const satisfies readonly DocKindRow[];

type Row = (typeof DOC_KINDS)[number];

/** Every kind the version comparison has a tab for. */
export type CompareDoc = Row["id"];
/** The kinds the stage review lists. */
export type ReviewDoc = Extract<Row, { review: { link: string } }>["id"];
/** The kinds that have a single-document file. */
export type DocFileType = Extract<Row, { fileKind: true }>["id"];

export const COMPARE_DOCS: readonly CompareDoc[] = DOC_KINDS.map((k) => k.id);
export const REVIEW_DOCS: readonly ReviewDoc[] = DOC_KINDS.filter((k) => k.review !== null).map((k) => k.id) as ReviewDoc[];
export const DOC_FILE_TYPES: readonly DocFileType[] = DOC_KINDS.filter((k) => k.fileKind).map((k) => k.id) as DocFileType[];

/** The name of a kind as the menu, the stage review and the comparison tabs write it. */
export const COMPARE_DOC_NAME: Readonly<Record<CompareDoc, string>> = Object.fromEntries(DOC_KINDS.map((k) => [k.id, k.name])) as Record<CompareDoc, string>;
export const DOC_NAME: Readonly<Record<ReviewDoc, string>> = COMPARE_DOC_NAME;
/** The words of the "Go to ..." link under a review item. */
export const DOC_GO: Readonly<Record<ReviewDoc, string>> = Object.fromEntries(DOC_KINDS.filter((k) => k.review).map((k) => [k.id, k.review!.go])) as Record<ReviewDoc, string>;
/** Where a review item of each kind points. */
export const REVIEW_LINK: Readonly<Record<ReviewDoc, string>> = Object.fromEntries(DOC_KINDS.filter((k) => k.review).map((k) => [k.id, k.review!.link])) as Record<ReviewDoc, string>;
/** What each document that has a file is called, in the words the site uses. */
export const DOC_WORDS: Readonly<Record<DocFileType, { one: string; many: string }>> = Object.fromEntries(DOC_KINDS.filter((k) => k.fileKind).map((k) => [k.id, k.words])) as Record<DocFileType, { one: string; many: string }>;
