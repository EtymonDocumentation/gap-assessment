/// <reference types="node" />
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDemoProject, buildTrdDocument, trdUnitModel, trdUnitsOf, type DocModel, type TrdMapping, type UnplacedChoice } from "@gap/engine";
import PizZip from "pizzip";
import { describe, expect, it, vi } from "vitest";
import { content, demos, designLoadouts, failureModes, riskLoadouts, samplingSuggestions, trdWriteups } from "../../../content/index";
import { importTemplateFile, renderDocx, type TrdRenderInput } from "../src/index";
import { GENERATED_AT, fixture } from "./fixtures";
import { plainText, strictDocx } from "./strict";

// Ease-of-use pass 3, row 4: content with no heading is never dropped without a choice, and "left out by choice" is only written when it was chosen.
vi.setConfig({ testTimeout: 120000 });

const project = buildDemoProject(content, demos["syr-305"], samplingSuggestions, designLoadouts, { loadouts: riskLoadouts, failureModes }, undefined, { writeups: trdWriteups });
const d = project.trd.documents[0]!;
const unitDoc: DocModel = trdUnitModel(buildTrdDocument(project, d, { generatedAt: GENERATED_AT, appVersion: "0.0.0-test", content }), d);
const dir = join(tmpdir(), "gap-docx-samples", "eou3c");
const at = (headingIndex: number, headingText: string, units: string[], existing: "replace" | "keep") => ({ headingIndex, headingText, units, existing });
const BASE: TrdMapping = {
  headings: [at(0, "Objective", ["writeup-purpose"], "replace"), at(1, "Applicability", ["writeup-scope"], "replace"), at(4, "Process Description", ["overview:wu_buffer_prep"], "replace"), at(8, "Document Sign-off", ["approval"], "replace")],
};
const placed = new Set(BASE.headings.flatMap((h) => h.units));
const everyone = (choice: UnplacedChoice): Record<string, UnplacedChoice> => Object.fromEntries(trdUnitsOf(unitDoc).filter((u) => u.id !== "front" && !placed.has(u.id)).map((u) => [u.id, choice]));

async function make(trd: TrdRenderInput, name: string) {
  const t = await importTemplateFile("brightwater-template.docx", fixture("brightwater-template.docx"));
  const out = await renderDocx({
    doc: unitDoc,
    tagData: {} as never,
    mode: "mapped",
    generatedAt: GENERATED_AT,
    template: { name: "Brightwater sample (fictional)", version: "2.1", sha256: t.sha256, fileName: "sample", bytes: t.bytes, analysis: t.analysis },
    trd,
  });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.docx`), out.bytes);
  return { out, text: plainText(strictDocx(out.bytes)) };
}

describe("content with no heading in a template (TRD)", () => {
  it("without a choice it is reported as not chosen and never worded 'by choice'", async () => {
    const { out, text } = await make({ mapping: BASE }, "no-choice");
    expect(out.notChosenBlocks.length).toBeGreaterThan(0);
    expect(out.omittedBlocks).toEqual([]);
    expect(text).not.toMatch(/left out by choice/i);
    expect(text).toMatch(/no choice was made/i);
  });

  it("'Keep at the end' writes every such section under Additional content", async () => {
    const { out, text } = await make({ mapping: BASE, unplaced: everyone("end") }, "choice-end");
    expect(out.notChosenBlocks).toEqual([]);
    expect(out.omittedBlocks).toEqual([]);
    expect(text).toContain("Additional content");
    expect(text).not.toMatch(/left out by choice|no choice was made/i);
    const lines = text.split("\n");
    expect(lines.indexOf("References")).toBeGreaterThan(lines.indexOf("Additional content"));
  });

  it("'Put under the nearest heading' writes the sections inside the template's headings, with no Additional content", async () => {
    const { out, text } = await make({ mapping: BASE, unplaced: everyone("nearest") }, "choice-nearest");
    expect(out.notChosenBlocks).toEqual([]);
    expect(out.omittedBlocks).toEqual([]);
    expect(text).not.toContain("Additional content");
    expect(text.split("\n")).toContain("References");
  });

  it("'Leave out' omits the sections and only then says 'left out by choice'", async () => {
    const { out, text } = await make({ mapping: BASE, unplaced: everyone("out") }, "choice-out");
    expect(out.notChosenBlocks).toEqual([]);
    expect(out.omittedBlocks).toContain("References");
    expect(text.split("\n")).not.toContain("References");
    expect(text).toMatch(/left out by choice/i);
  });

  it("no section is lost: each one is either in the file or named as left out", async () => {
    for (const choice of ["end", "nearest", "out"] as const) {
      const { out, text } = await make({ mapping: BASE, unplaced: everyone(choice) }, `account-${choice}`);
      for (const title of ["References", "Acronyms"]) {
        const written = text.split("\n").includes(title);
        expect(written || out.omittedBlocks.includes(title) || text.includes(title)).toBe(true);
      }
    }
  });
});

describe("the template's own version", () => {
  /** The fixture with its core properties replaced: a <cp:version> and a <cp:revision> (a save counter) are set as given. */
  function withProps(core: string): Uint8Array {
    const zip = new PizZip(fixture("brightwater-template.docx"));
    zip.file(
      "docProps/core.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${core}</cp:coreProperties>`,
    );
    return zip.generate({ type: "uint8array" });
  }

  it("is read from the file's cp:version property", async () => {
    const t = await importTemplateFile("v.docx", withProps("<cp:version>3.2</cp:version><cp:revision>14</cp:revision>"));
    expect(t.documentVersion).toBe("3.2");
  });

  it("is not made up: cp:revision (a save counter) and a missing property both give no version", async () => {
    expect((await importTemplateFile("r.docx", withProps("<cp:revision>14</cp:revision>"))).documentVersion).toBeUndefined();
    expect((await importTemplateFile("n.docx", withProps(""))).documentVersion).toBeUndefined();
  });
});

describe("tags typed in a template's own text (headings mode)", () => {
  async function withTag(text: string, tagData: object) {
    const zip = new PizZip(fixture("brightwater-template.docx"));
    const xml = zip.file("word/document.xml")!.asText();
    expect(xml).toContain("Describe the objective of this document");
    zip.file("word/document.xml", xml.replace("Describe the objective of this document", text));
    const t = await importTemplateFile("tagged.docx", zip.generate({ type: "uint8array" }));
    const keep: TrdMapping = { headings: BASE.headings.map((h) => (h.headingIndex === 0 ? { ...h, existing: "keep" as const } : h)) };
    const out = await renderDocx({
      doc: unitDoc,
      tagData: tagData as never,
      mode: "mapped",
      generatedAt: GENERATED_AT,
      template: { name: "Brightwater sample (fictional)", version: "2.1", sha256: t.sha256, fileName: "sample", bytes: t.bytes, analysis: t.analysis },
      trd: { mapping: keep, unplaced: everyone("end") },
    });
    return { out, text: plainText(strictDocx(out.bytes)) };
  }

  it("fills {title} and {program} like the other kinds of Word document", async () => {
    const { text } = await withTag("Program {program}: {title}", { title: "Transfer report", program: "ARX-217" });
    expect(text).toContain("Program ARX-217: Transfer report");
    expect(text).not.toContain("{program}");
  });

  it("leaves the text as typed, with a warning, when it also holds a tag it cannot fill here", async () => {
    const { out, text } = await withTag("Program {program} {#gaps}x{/gaps}", { title: "T", program: "ARX-217" });
    expect(text).toContain("{program}");
    expect(out.warnings.some((w) => /left as typed/.test(w))).toBe(true);
  });
});
