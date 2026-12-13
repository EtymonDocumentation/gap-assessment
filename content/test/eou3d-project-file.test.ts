// Ease-of-use pass 3, job D: project import / export. Rows 19-21: replace an existing project (nothing lost: the old state is kept in
// the version history), plain error words, and each document exported on its own and imported into a project. Fictional data only.
import {
  buildDemoProject,
  documentImportOptions,
  documentsOfType,
  exportDocumentFile,
  exportedDocumentMessage,
  exportedProjectMessage,
  holdsOf,
  holdsText,
  importDocumentInto,
  projectFromDocumentFile,
  readImportFile,
  readVersion,
  replaceProjectFromFile,
} from "@gap/engine";
import { DOC_FILE_TYPES, excipientAssessments, ImportError, parseProject, SCHEMA_VERSION, type Actor, type DocFileType, type Project } from "@gap/process-model";
import { describe, expect, it, vi } from "vitest";
import { content, demos, designLoadouts, failureModes, mbrLibrary, riskLoadouts, samplingSuggestions } from "../index";

vi.setConfig({ testTimeout: 120_000 });

const NOW = "2026-12-12T09:00:00.000Z";
const ACTOR: Actor = { name: "A. Tester (fictional)", role: "QA", at: NOW };
const base = buildDemoProject(content, demos["arx-217"], samplingSuggestions, designLoadouts, { loadouts: riskLoadouts, failureModes }, { library: mbrLibrary });

const asText = (o: unknown) => JSON.stringify(o);
const idOf = (p: Project, type: DocFileType) => (type === "gap" ? undefined : documentsOfType(p, type)[0]!.id);
const listOf = (p: Project, type: Exclude<DocFileType, "gap">) => ({ sampling: p.sampling.plans, risk: p.risk.assessments, trd: p.trd.documents, mbr: p.mbr.records, excipient: excipientAssessments(p) })[type];

describe("a project file is checked and described in plain words", () => {
  it("says what the project holds", () => {
    const h = holdsOf(base);
    expect(h.sampling).toBeGreaterThan(0);
    expect(holdsText(h)).toMatch(/^gap assessment, .*batch record.* and .*excipient assessment/);
    expect(holdsText({ gap: false, sampling: 0, risk: 0, trd: 0, mbr: 0, excipient: 0 })).toBe("no documents yet");
    expect(exportedProjectMessage("x.json", base)).toMatch(/^Exported x\.json\. It holds the whole project: gap assessment/);
  });

  it("an older whole-project file still imports", () => {
    const old = JSON.parse(asText(base)) as Record<string, unknown>;
    old.schemaVersion = "1.37.0";
    const r = readImportFile(asText(old));
    expect(r.kind).toBe("project");
    if (r.kind === "project") expect(r.project.schemaVersion).toBe(SCHEMA_VERSION);
  });

  const words = (text: string): string => {
    try {
      readImportFile(text);
    } catch (e) {
      expect(e).toBeInstanceOf(ImportError);
      return (e as ImportError).message;
    }
    throw new Error("the file was accepted");
  };

  it("uses plain words for every kind of bad file", () => {
    expect(words("{nope")).toBe("This is not a Cascade project file");
    expect(words(asText({ hello: 1 }))).toBe("This is not a Cascade project file");
    expect(words(asText([1, 2]))).toBe("This is not a Cascade project file");
    expect(words(asText({ ...JSON.parse(asText(base)), schemaVersion: "9.9.9" }))).toBe("This file comes from a newer version of Cascade. Update the site to open it");
    expect(words(asText({ ...JSON.parse(asText(base)), schemaVersion: "1.36.050" }))).not.toMatch(/Unsupported|schemaVersion/);
  });

  it("says what failed validation, with the names a person sees", () => {
    const broken = JSON.parse(asText(base)) as Project;
    broken.sampling.plans[0]!.title = undefined as never;
    delete (broken as Partial<Project>).meta;
    const msg = words(asText(broken));
    expect(msg).toContain("nothing was imported");
    expect(msg).toContain("project details");
    expect(msg).toContain("sampling plan 1, title is missing");
    expect(msg).not.toMatch(/schemaVersion|validation|\bmeta\b|\.0\./);
    try {
      readImportFile(asText(broken));
    } catch (e) {
      expect((e as ImportError).plainIssues.length).toBeGreaterThan(1);
    }
  });

  it("a file that holds one document is not accepted as a whole project", () => {
    const f = exportDocumentFile(base, "sampling", idOf(base, "sampling"), NOW);
    expect(() => parseProject(JSON.parse(asText(f)))).toThrow(/holds one document, not a whole project/);
  });
});

describe("each document on its own: export, read, import", () => {
  for (const type of DOC_FILE_TYPES) {
    it(`${type}: the file round-trips through text and keeps the document exactly`, async () => {
      const file = exportDocumentFile(base, type, idOf(base, type), NOW);
      expect(file.fileKind).toBe("document");
      expect(file.schemaVersion).toBe(SCHEMA_VERSION);
      expect(exportedDocumentMessage("f.json", file)).toContain("It does not hold the rest of the project");
      const read = readImportFile(asText(file));
      expect(read.kind).toBe("document");
      if (read.kind !== "document") return;
      expect(read.file.document).toEqual(file.document);

      // As a new project that holds only this document.
      const made = await projectFromDocumentFile(read.file, ACTOR, []);
      const opened = parseProject(JSON.parse(asText(made.project)));
      if (type === "gap") expect(opened.answers).toEqual(base.answers);
      else expect(listOf(opened, type)).toEqual([file.document]);
      // Everything the document cites travels with it (its sources are in the new project).
      for (const s of file.sources) expect(opened.sources.some((x) => x.id === s.id)).toBe(true);
    });
  }

  it("gives a document that already has its number a new one when it is added (no overwrite)", async () => {
    const file = exportDocumentFile(base, "sampling", idOf(base, "sampling"), NOW);
    const before = base.sampling.plans.length;
    const r = await importDocumentInto(base, file, { mode: "add" }, ACTOR);
    expect(r.project.sampling.plans).toHaveLength(before + 1);
    const added = r.project.sampling.plans[before]!;
    expect(added.id).not.toBe(file.document && (file.document as { id: string }).id);
    expect(r.summary).toContain("Added sampling plan");
    expect(r.notLinked).toEqual([]);
    parseProject(JSON.parse(asText(r.project)));
    // The original plan is untouched.
    expect(r.project.sampling.plans[0]).toEqual(base.sampling.plans[0]);
  });

  it("replaces a document, keeps its number, and saves the old state first so it can be got back", async () => {
    const plan = base.sampling.plans[0]!;
    const other = structuredClone(base);
    other.sampling.plans[0]!.title = "A different plan (fictional)";
    const file = exportDocumentFile(other, "sampling", plan.id, NOW);
    const refused = importDocumentInto(base, file, { mode: "replace", targetId: plan.id, reason: " " }, ACTOR);
    await expect(refused).rejects.toThrow(/Say why/);
    const r = await importDocumentInto(base, file, { mode: "replace", targetId: plan.id, reason: "The plan was reworked offline" }, ACTOR);
    expect(r.project.sampling.plans).toHaveLength(base.sampling.plans.length);
    expect(r.project.sampling.plans[0]!.title).toBe("A different plan (fictional)");
    expect(r.project.sampling.plans[0]!.id).toBe(plan.id);
    expect(r.savedVersion).toBeTruthy();
    const log = r.project.changeLog.at(-1)!;
    expect(log.action).toBe("document_replace");
    expect(log.detail).toContain("The plan was reworked offline");
    // Nothing lost: the version made before holds the old plan.
    const entry = r.project.versionHistory!.entries.at(-1)!;
    expect(entry.reason).toContain("The plan was reworked offline");
    const back = await readVersion(entry);
    expect(back.sampling.plans[0]!.title).toBe(plan.title);
  });

  it("the gap assessment: added only to an empty gap assessment, replaced (with the old kept) otherwise", async () => {
    const file = exportDocumentFile(base, "gap", undefined, NOW);
    expect(documentImportOptions(base, readOk(file)).canAdd).toBe(false);
    await expect(importDocumentInto(base, readOk(file), { mode: "add" }, ACTOR)).rejects.toThrow(/Replace it instead/);
    const other = structuredClone(base);
    other.answers = other.answers.slice(0, 3);
    const small = exportDocumentFile(other, "gap", undefined, NOW);
    const r = await importDocumentInto(base, readOk(small), { mode: "replace", reason: "Use the shorter set", targetId: "" }, ACTOR);
    expect(r.project.answers).toHaveLength(3);
    const back = await readVersion(r.project.versionHistory!.entries.at(-1)!);
    expect(back.answers).toHaveLength(base.answers.length);
    // The sampling plans, TRD and batch records of the project are not touched.
    expect(r.project.sampling.plans).toEqual(base.sampling.plans);
    parseProject(JSON.parse(asText(r.project)));
  });
});

const readOk = (file: unknown) => {
  const r = readImportFile(asText(file));
  if (r.kind !== "document") throw new Error("not a document file");
  return r.file;
};

describe("links between documents are kept or reported, never broken silently", () => {
  it("a batch record put into the project it came from is fully linked", async () => {
    const file = readOk(exportDocumentFile(base, "mbr", idOf(base, "mbr"), NOW));
    expect(file.links.length).toBeGreaterThan(0);
    const r = await importDocumentInto(base, file, { mode: "add" }, ACTOR);
    expect(r.notLinked).toEqual([]);
  });

  it("a batch record put into a project without its TRD says so in plain words", async () => {
    const file = readOk(exportDocumentFile(base, "mbr", idOf(base, "mbr"), NOW));
    const r = await projectFromDocumentFile(file, ACTOR, []);
    expect(r.notLinked.length).toBeGreaterThan(0);
    expect(r.notLinked.every((l) => l.startsWith("Not linked: This batch record"))).toBe(true);
    expect(r.notLinked.join("\n")).toMatch(/which is not in this project/);
    expect(r.project.changeLog.at(-1)!.detail).toContain("Not linked");
    expect(r.notLinked.join(" ")).not.toMatch(/trdId|planId|undefined/);
  });

  it("the same number but a different title is reported, not trusted", async () => {
    const file = readOk(exportDocumentFile(base, "mbr", idOf(base, "mbr"), NOW));
    const renamed = structuredClone(base);
    renamed.mbr.records = [];
    renamed.trd.documents[0]!.title = "Some other TRD (fictional)";
    const r = await importDocumentInto(renamed, file, { mode: "add" }, ACTOR);
    expect(r.notLinked.join("\n")).toMatch(/is called "Some other TRD \(fictional\)"/);
  });

  it("a risk assessment that cites gap register numbers from another project says they may differ", async () => {
    const file = readOk(exportDocumentFile(base, "risk", idOf(base, "risk"), NOW));
    const cites = file.links.some((l) => l.kind === "gap-register" || l.kind === "sampling-point");
    const r = await projectFromDocumentFile(file, ACTOR, []);
    if (cites) expect(r.notLinked.length).toBeGreaterThan(0);
    expect(r.notLinked.join(" ")).not.toMatch(/undefined/);
  });

  it("a source with the same number but different content is not silently reused", async () => {
    const file = readOk(exportDocumentFile(base, "sampling", idOf(base, "sampling"), NOW));
    if (file.sources.length === 0) return;
    const target = structuredClone(base);
    target.sampling.plans = [];
    const s = target.sources.find((x) => x.id === file.sources[0]!.id)!;
    s.label = "A different source (fictional)";
    const r = await importDocumentInto(target, file, { mode: "add" }, ACTOR);
    expect(r.project.sources.find((x) => x.id === s.id)!.label).toBe("A different source (fictional)");
    expect(r.project.sources.some((x) => x.id === `${s.id}-2` && x.label === file.sources[0]!.label)).toBe(true);
    parseProject(JSON.parse(asText(r.project)));
  });
});

describe("replacing a whole project", () => {
  it("keeps the project's id and name, saves the old state as a version, and the file's content is in", async () => {
    const existing = structuredClone(base);
    existing.meta.title = "The project being replaced (fictional)";
    const incoming = structuredClone(base);
    incoming.meta.id = "prj-from-file";
    incoming.meta.title = "From the file (fictional)";
    incoming.sampling.plans = incoming.sampling.plans.slice(0, 1);
    const r = await replaceProjectFromFile(existing, incoming, ACTOR, "The file has the agreed version", "plan.json");
    expect(r.project.meta.id).toBe(existing.meta.id);
    expect(r.project.meta.title).toBe("The project being replaced (fictional)");
    expect(r.project.sampling.plans).toHaveLength(1);
    expect(r.before).toContain("sampling plan");
    expect(r.project.changeLog.at(-1)!.action).toBe("project_replace");
    expect(r.project.changeLog.at(-1)!.detail).toContain("The file has the agreed version");
    parseProject(JSON.parse(asText(r.project)));
    // Nothing lost: the saved version is the project as it was.
    const entry = r.project.versionHistory!.entries.at(-1)!;
    expect(entry.label).toBe(r.savedVersion);
    const back = await readVersion(entry);
    expect(back.sampling.plans).toHaveLength(existing.sampling.plans.length);
    expect(back.meta.title).toBe("The project being replaced (fictional)");
  });

  it("needs a reason and changes nothing without one", async () => {
    await expect(replaceProjectFromFile(base, base, ACTOR, "  ", "x.json")).rejects.toThrow(/Say why/);
    await expect(replaceProjectFromFile(base, base, ACTOR, "ab", "x.json")).rejects.toThrow(/Say why/);
  });
});

describe("the excipient assessment on its own (schema 1.39.0)", () => {
  const exId = documentsOfType(base, "excipient")[0]!.id;

  it("is exported on its own and says in plain words what the file holds", () => {
    const file = exportDocumentFile(base, "excipient", exId, NOW);
    expect(file.docType).toBe("excipient");
    expect(file.holds).toContain("one excipient assessment");
    expect(holdsOf(base).excipient).toBeGreaterThan(0);
    expect(holdsText(holdsOf(base))).toContain("excipient assessment");
  });

  it("added to the project it came from gets the next number and every fact moves with it", async () => {
    const file = exportDocumentFile(base, "excipient", exId, NOW);
    const before = excipientAssessments(base).length;
    const r = await importDocumentInto(base, file, { mode: "add" }, ACTOR);
    const list = excipientAssessments(r.project);
    expect(list).toHaveLength(before + 1);
    const added = list[before]!;
    expect(added.id).not.toBe(exId);
    expect(r.summary).toContain("Added excipient assessment");
    // The facts are stored under paths that hold the assessment's number, and the schema checks that they agree: the project must still open.
    expect(asText(added)).not.toContain(`excipient.${exId}.`);
    parseProject(JSON.parse(asText(r.project)));
    expect(list[0]).toEqual(excipientAssessments(base)[0]);
  });

  it("replaced keeps the number of the one it replaces and saves the old state first", async () => {
    const other = structuredClone(base);
    other.excipients!.assessments[0]!.title = "A different assessment (fictional)";
    const file = exportDocumentFile(other, "excipient", exId, NOW);
    const r = await importDocumentInto(base, file, { mode: "replace", targetId: exId, reason: "Reworked offline" }, ACTOR);
    expect(excipientAssessments(r.project)[0]!.title).toBe("A different assessment (fictional)");
    expect(excipientAssessments(r.project)[0]!.id).toBe(exId);
    expect(r.savedVersion).toBeTruthy();
    parseProject(JSON.parse(asText(r.project)));
  });

  it("names the risk assessments it points at as risk assessments, not as excipient assessments", async () => {
    const file = exportDocumentFile(base, "excipient", exId, NOW);
    const riskIds = new Set(excipientAssessments(base)[0]!.lines.flatMap((l) => l.links.riskItems.map((i) => i.assessmentId)));
    expect(file.links.filter((l) => l.kind === "risk").map((l) => l.id).sort()).toEqual([...riskIds].sort());
    expect(file.links.some((l) => l.kind === "excipient")).toBe(false);
    const made = await projectFromDocumentFile(readOk(file), ACTOR, []);
    for (const id of riskIds) expect(made.notLinked.join(" ")).toContain(`risk assessment ${id}`);
    expect(made.notLinked.join(" ")).not.toContain("excipient assessment EXA");
  });

  it("an older single-document file (1.38.0) still reads, and a kind this site does not know is refused", () => {
    const old = JSON.parse(asText(exportDocumentFile(base, "sampling", idOf(base, "sampling"), NOW))) as Record<string, unknown>;
    old.schemaVersion = "1.38.0";
    expect(readImportFile(asText(old)).kind).toBe("document");
    const odd = JSON.parse(asText(exportDocumentFile(base, "excipient", exId, NOW))) as Record<string, unknown>;
    odd.docType = "pdf";
    expect(() => readImportFile(asText(odd))).toThrow(ImportError);
  });
});
