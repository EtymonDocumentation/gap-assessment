// The export format table and the document kinds table (refactor step 3): the lists that used to be written by hand in several places are
// read from two tables, and the stored strings did not change. Fictional data only.
import { describe, expect, it } from "vitest";
import { COMPARE_DOCS, DOC_FILE_TYPES, DOC_GO, DOC_KINDS, DOC_WORDS, EXPORT_FORMAT_IDS, EXPORT_FORMAT_TABLE, FORMAT_LABEL, REVIEW_DOCS, REVIEW_LINK, documentStateSchema, exportFamilyOf, isExportFormat, isFamily } from "../src";

// The 23 strings a project may already hold in its export history. They are the contract: a project file made before this table must still open.
const STORED = ["markdown", "html", "docx", "trd-seed-json", "trd-outline-docx", "trd-outline-html", "sampling-plan-docx", "sampling-plan-html", "sampling-cmo-instructions-docx", "sampling-cmo-instructions-html", "sampling-bom-docx", "sampling-bom-html", "risk-assessment-docx", "risk-assessment-html", "trd-docx", "trd-html", "trd-evidence-docx", "trd-evidence-html", "mbr-docx", "mbr-html", "excipient-docx", "excipient-html", "excipient-markdown"];

describe("the export format table", () => {
  it("holds exactly the formats a project can already store, each once", () => {
    expect([...EXPORT_FORMAT_IDS]).toEqual(STORED);
    expect(new Set(EXPORT_FORMAT_IDS).size).toBe(EXPORT_FORMAT_TABLE.length);
  });

  it("gives every format a label and a family", () => {
    for (const r of EXPORT_FORMAT_TABLE) {
      expect(FORMAT_LABEL[r.id]).toBe(r.label);
      expect(exportFamilyOf(r.id)).toBe(r.family);
    }
    expect(FORMAT_LABEL["excipient-markdown"]).toBe("Excipient assessment (Markdown)");
  });

  it("keeps the families the old string tests drew", () => {
    expect(isFamily("trd-seed-json", "trd")).toBe(true);
    expect(isFamily("trd-docx", "trd")).toBe(false);
    expect(isFamily("trd-docx", "trd-document", "trd-evidence")).toBe(true);
    expect(isFamily("trd-evidence-html", "trd-evidence")).toBe(true);
    expect(isFamily("sampling-cmo-instructions-docx", "sampling")).toBe(false);
    expect(isFamily("excipient-markdown", "excipient")).toBe(true);
    expect(exportFamilyOf("docx")).toBe("gap");
    expect(isExportFormat("pdf")).toBe(false);
    expect(exportFamilyOf("pdf")).toBeUndefined();
  });

  it("is what the project schema accepts for an export record, and nothing else", () => {
    const rec = (format: string) => ({ exports: [{ at: "2026-12-13T09:00:00.000Z", format, template: { mode: "builtin", name: "Built-in default", version: "1.0.0" }, fingerprint: "0123456789abcdef" }] });
    for (const f of STORED) expect(documentStateSchema.safeParse(rec(f)).success, f).toBe(true);
    expect(documentStateSchema.safeParse(rec("pdf")).success).toBe(false);
  });
});

describe("the document kinds table", () => {
  it("lists the documents in the order the stage review, the comparison and the files use", () => {
    expect([...REVIEW_DOCS]).toEqual(["gap", "trd", "sampling", "mbr", "risk", "excipient"]);
    expect([...COMPARE_DOCS]).toEqual(["gap", "trd", "sampling", "mbr", "risk", "excipient", "areas"]);
    expect([...DOC_FILE_TYPES].sort()).toEqual(["excipient", "gap", "mbr", "risk", "sampling", "trd"]);
  });

  it("keeps the words and links the pages showed before", () => {
    expect(DOC_WORDS.trd.one).toBe("technical requirements document (TRD)");
    expect(DOC_WORDS.excipient).toEqual({ one: "excipient assessment", many: "excipient assessments" });
    expect(DOC_GO.gap).toBe("Go to the gap assessment (validation page)");
    expect(REVIEW_LINK).toMatchObject({ gap: "/validation", trd: "/trd", sampling: "/sampling", mbr: "/mbr", risk: "/risk", excipient: "/excipient" });
  });

  it("has one row per id", () => {
    expect(new Set(DOC_KINDS.map((k) => k.id)).size).toBe(DOC_KINDS.length);
  });
});
