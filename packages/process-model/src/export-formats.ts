/**
 * The export formats: the one table of the outputs a document can be downloaded as. The zod enum of the export record
 * (`DocumentExport.format`), the TypeScript union, the plain-word label, the "family" (which document an output belongs to, so each
 * output is compared with its own previous download) and the `isXFormat` helpers are all read from here. A new output is one row.
 * The ids are what a project stores in its export history, so they never change.
 */
export type ExportFamily = "gap" | "trd" | "trd-document" | "trd-evidence" | "mbr" | "sampling" | "sampling-cmo" | "sampling-bom" | "risk" | "excipient";

export interface ExportFormatRow {
  /** The stored string. */
  readonly id: string;
  /**
   * Which document the output belongs to: the gap assessment, the TRD seed outputs, the TRD module's own document, its evidence record, the
   * batch record, the sampling plan, the CMO reporting instructions, the sampling bill of materials, the risk assessment or the excipient
   * assessment. The evidence record is its own family: it is a different document from the standard TRD, so its first download has nothing
   * to compare with. The CMO instructions are not "gap": their downloads were once compared with gap downloads.
   */
  readonly family: ExportFamily;
  /** The words the export history uses. */
  readonly label: string;
  /** The file extension of the download (no dot). */
  readonly extension: "md" | "html" | "docx" | "json";
}

export const EXPORT_FORMAT_TABLE = [
  { id: "markdown", family: "gap", label: "Markdown", extension: "md" },
  { id: "html", family: "gap", label: "HTML", extension: "html" },
  { id: "docx", family: "gap", label: "Word", extension: "docx" },
  { id: "trd-seed-json", family: "trd", label: "TRD seed (JSON)", extension: "json" },
  { id: "trd-outline-docx", family: "trd", label: "TRD outline (Word)", extension: "docx" },
  { id: "trd-outline-html", family: "trd", label: "TRD outline (HTML)", extension: "html" },
  { id: "sampling-plan-docx", family: "sampling", label: "Sampling plan (Word)", extension: "docx" },
  { id: "sampling-plan-html", family: "sampling", label: "Sampling plan (HTML)", extension: "html" },
  { id: "sampling-cmo-instructions-docx", family: "sampling-cmo", label: "CMO reporting instructions (Word)", extension: "docx" },
  { id: "sampling-cmo-instructions-html", family: "sampling-cmo", label: "CMO reporting instructions (HTML)", extension: "html" },
  { id: "sampling-bom-docx", family: "sampling-bom", label: "Sampling bill of materials (Word)", extension: "docx" },
  { id: "sampling-bom-html", family: "sampling-bom", label: "Sampling bill of materials (HTML)", extension: "html" },
  { id: "risk-assessment-docx", family: "risk", label: "Risk assessment (Word)", extension: "docx" },
  { id: "risk-assessment-html", family: "risk", label: "Risk assessment (HTML)", extension: "html" },
  { id: "trd-docx", family: "trd-document", label: "TRD (Word)", extension: "docx" },
  { id: "trd-html", family: "trd-document", label: "TRD (HTML)", extension: "html" },
  { id: "trd-evidence-docx", family: "trd-evidence", label: "TRD evidence record (Word)", extension: "docx" },
  { id: "trd-evidence-html", family: "trd-evidence", label: "TRD evidence record (HTML)", extension: "html" },
  { id: "mbr-docx", family: "mbr", label: "Batch record (Word)", extension: "docx" },
  { id: "mbr-html", family: "mbr", label: "Batch record (HTML)", extension: "html" },
  { id: "excipient-docx", family: "excipient", label: "Excipient assessment (Word)", extension: "docx" },
  { id: "excipient-html", family: "excipient", label: "Excipient assessment (HTML)", extension: "html" },
  { id: "excipient-markdown", family: "excipient", label: "Excipient assessment (Markdown)", extension: "md" },
] as const satisfies readonly ExportFormatRow[];

export type ExportFormat = (typeof EXPORT_FORMAT_TABLE)[number]["id"];

/** The ids as the tuple a zod enum needs. */
export const EXPORT_FORMAT_IDS = EXPORT_FORMAT_TABLE.map((r) => r.id) as unknown as readonly [ExportFormat, ...ExportFormat[]];

/** The plain-word label of each format (the export history's "Format" column). */
export const FORMAT_LABEL: Readonly<Record<ExportFormat, string>> = Object.fromEntries(EXPORT_FORMAT_TABLE.map((r) => [r.id, r.label])) as Record<ExportFormat, string>;

const FAMILY_OF: ReadonlyMap<string, ExportFamily> = new Map(EXPORT_FORMAT_TABLE.map((r) => [r.id, r.family]));

/** Which document an output belongs to (see ExportFormatRow.family). A string that is not a format belongs to none. */
export function exportFamilyOf(format: string): ExportFamily | undefined {
  return FAMILY_OF.get(format);
}

/** True when the string is one of the formats of the table. */
export function isExportFormat(format: string): format is ExportFormat {
  return FAMILY_OF.has(format);
}

/** True when the format belongs to one of these families. */
export function isFamily(format: string, ...families: readonly ExportFamily[]): boolean {
  const f = FAMILY_OF.get(format);
  return f !== undefined && families.includes(f);
}
