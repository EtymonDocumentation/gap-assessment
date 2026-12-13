import {
  ADDED_STEP_NOTE,
  applySamplingImport,
  buildDemoProject,
  buildSamplingData,
  buildSamplingPlanDocument,
  MATCH_NEW,
  samplingCounts,
  samplingFileSummary,
  samplingSessionFromData,
  samplingSessionFromOther,
  suggestMatch,
  unitOpLabels,
  type SamplingDecisions,
  type SamplingImportSession,
} from "@gap/engine";
import { describe, expect, it, vi } from "vitest";
import { content, demos, designLoadouts, failureModes, riskLoadouts, samplingImportSynonyms, samplingSuggestions } from "../../../content/index";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderHtml } from "@gap/renderers";
import { importTemplateFile, readUpload, renderDocx } from "../src/index";
import { foreignDocx, p, table } from "./i2-foreign";
import { foreignSamplingBodyXml } from "./i3-foreign";
import { GENERATED_AT, fixture } from "./fixtures";
import { plainText, strictDocx } from "./strict";

vi.setConfig({ testTimeout: 60000 });

// Job EOU3-A: the sampling plan upload must be trustworthy. A plan exported by this site comes back with its batches, the reason for the
// number of batches and its responsible parties; an unknown step is added (and says so); Update asks per row; counts equal what was stored.
// Every value is fictional.
const actor = { name: "Test reviewer", at: GENERATED_AT };
const syn = samplingImportSynonyms;
const base = buildDemoProject(content, demos["arx-217"], samplingSuggestions, designLoadouts, { loadouts: riskLoadouts, failureModes });
const planId = base.sampling.plans[0]!.id;

// The demo plan: it has 3 batches, a reason for the number of batches and 4 responsible parties.
const project = base;
const plan = project.sampling.plans[0]!;
const labels = unitOpLabels(content, project);

async function exportPlan(): Promise<Uint8Array> {
  const doc = buildSamplingPlanDocument(content, project, plan, samplingSuggestions, { generatedAt: GENERATED_AT, appVersion: "0.0.0-test" });
  return (await renderDocx({ doc, mode: "builtin", generatedAt: GENERATED_AT, dataPart: { kind: "sampling-data", json: buildSamplingData(content, project, plan, doc) } })).bytes;
}
const sessionOf = async (): Promise<SamplingImportSession> => samplingSessionFromData(readUpload(await exportPlan(), "plan.docx"), syn);
/** Everything the file can give, accepted as it stands (exact values and the extras). */
const acceptAll = (s: SamplingImportSession): SamplingDecisions => ({
  ...Object.fromEntries(s.fields.filter((f) => f.value && !f.unreadable && !f.change).map((f) => [f.id, { value: f.value }])),
  ...Object.fromEntries((s.extras ?? []).map((e) => [e.id, { value: e.text }])),
});

describe("the site's own Word export comes back whole (row 1)", () => {
  it("reads the batches, the reason and the parties from the export, as separate things to accept", async () => {
    const s = await sessionOf();
    expect(plan.batches).toHaveLength(3);
    expect(plan.parties).toHaveLength(4);
    expect(plan.batchRationale).not.toBe("");
    const extras = s.extras ?? [];
    expect(extras.filter((e) => e.kind === "batch")).toHaveLength(3);
    expect(extras.filter((e) => e.kind === "rationale")).toHaveLength(1);
    expect(extras.filter((e) => e.kind === "party")).toHaveLength(4);
    // Nothing is taken until it is accepted, and every extra is an open value.
    const none = samplingCounts(s, {});
    expect(none.taken).toBe(0);
    expect(none.open).toBe(s.fields.length + extras.length);
  });

  it("says what was found and what was not, with counts, and never claims more than was read", async () => {
    const s = await sessionOf();
    const sum = samplingFileSummary(s);
    expect(sum.found.join(" | ")).toContain("3 batches");
    expect(sum.found.join(" | ")).toContain("4 responsible parties");
    expect(sum.found.join(" | ")).toContain(`${plan.points.length} sampling points`);
    expect(sum.notRead.length).toBeGreaterThan(0);
    expect(s.readAs).not.toMatch(/read exactly from the data stored in it\.?$/);
    expect(s.readAs).toMatch(/Not read from your file/);
  });

  it("makes a new plan with the same batches, points, reason and parties (round trip), and 'values taken' equals what was stored", async () => {
    const s = await sessionOf();
    const dec = acceptAll(s);
    const r = applySamplingImport(project, s, dec, { actor, content, syn, target: { kind: "new", title: plan.title } });
    const made = r.project.sampling.plans.find((p) => p.id === r.planId)!;
    expect(made.batches.map((b) => [b.label, b.batchSize, b.batchSizeUnit])).toEqual(plan.batches.map((b) => [b.label, b.batchSize, b.batchSizeUnit]));
    expect(made.batchRationale).toBe(plan.batchRationale);
    expect(made.parties.map((p) => [p.party, p.name, p.role])).toEqual(plan.parties.map((p) => [p.party, p.name, p.role]));
    expect(made.points.map((p) => p.attribute)).toEqual(plan.points.map((p) => p.attribute.trim()));
    expect(r.extras).toEqual({ batches: 3, rationale: 1, parties: 4 });
    // Every decided value was stored: the count says so, and it is the number of decisions.
    expect(r.counts.taken).toBe(Object.keys(dec).length);
    // The open items are what really is open: nothing of the extras remains open.
    expect(samplingCounts(s, dec).open).toBe(s.fields.filter((f) => !dec[f.id]).length);
  });

  it("updating the plan from its own unchanged file adds no batch, party or point twice", async () => {
    const s = await sessionOf();
    const matches = Object.fromEntries(s.rows.map((row) => [row.n, suggestMatch(plan, s, row, labels, project.meta.id).pointId!]));
    const r = applySamplingImport(project, s, acceptAll(s), { actor, content, syn, target: { kind: "update", planId: plan.id }, matches });
    const after = r.project.sampling.plans[0]!;
    expect(after.points).toHaveLength(plan.points.length);
    expect(after.batches).toHaveLength(3);
    expect(after.parties).toHaveLength(4);
    expect(r.added).toBe(0);
    expect(r.updated).toBe(0);
    expect(r.same).toBeGreaterThan(0);
    expect(r.counts.taken).toBe(Object.keys(acceptAll(s)).length);
  });
});

describe("a process step that is not in the plan is added, and says so (row 2)", () => {
  it("adds it to the step list with a note, in a new plan and in an update, and stores every typed value", async () => {
    const s = await sessionOf();
    const row = s.rows[0]!;
    const fid = (c: string) => `sampling.row.${row.n}.${c}`;
    const typed: SamplingDecisions = {
      [fid("step")]: { value: "Fictional inspection step" },
      [fid("attribute")]: { value: "Fill weight" },
      [fid("amount")]: { value: "20 vials" },
    };
    const target = project.sampling.plans[0]!.points.find((p) => p.id === row.pointId)!;
    for (const mode of ["new", "update"] as const) {
      const r = applySamplingImport(project, s, typed, {
        actor,
        content,
        syn,
        target: mode === "new" ? { kind: "new", title: "Typed" } : { kind: "update", planId: plan.id },
        matches: mode === "new" ? undefined : { [row.n]: target.id },
      });
      const made = r.project.sampling.plans.find((p) => p.id === r.planId)!;
      const step = made.steps.find((x) => x.label === "Fictional inspection step");
      expect(step, mode).toBeDefined();
      expect(step!.notes ?? "").toContain(ADDED_STEP_NOTE);
      expect(r.stepsAdded).toEqual(["Fictional inspection step"]);
      const point = mode === "new" ? made.points[0]! : made.points.find((p) => p.id === target.id)!;
      expect(point.attribute).toBe("Fill weight");
      expect(point.quantity).toMatchObject({ value: 20, unit: "vials" });
      expect(point.flow?.stepId).toBe(step!.id);
      // "N values taken" equals what was stored: three typed values, three stored.
      expect(r.counts.taken).toBe(3);
    }
  });

  it("the count does not include a typed value that could not be stored", async () => {
    const s = await sessionOf();
    const row = s.rows[0]!;
    const r = applySamplingImport(project, s, { [`sampling.row.${row.n}.amount`]: { value: "plenty" } }, { actor, content, syn, target: { kind: "new", title: "Bad amount" } });
    expect(r.counts.taken).toBe(0);
  });
});

describe("Update asks per row which point it is (row 3)", () => {
  it("suggests the point by its ID and says why, and never changes a row nobody confirmed", async () => {
    const s = await sessionOf();
    const row = s.rows[0]!;
    const sg = suggestMatch(plan, s, row, labels, project.meta.id);
    expect(sg.pointId).toBe(row.pointId);
    expect(sg.why).toBe(`same ID ${row.pointId}`);
    const attr = `sampling.row.${row.n}.attribute`;
    const r = applySamplingImport(project, s, { [attr]: { value: "Something else" } }, { actor, content, syn, target: { kind: "update", planId: plan.id } });
    expect(r.updated + r.added).toBe(0);
    expect(r.project.sampling.plans[0]).toEqual(plan);
    expect(r.warnings.join(" ")).toMatch(/left out: you did not say which point/);
  });

  it("a row confirmed as 'New point' adds a point, a row confirmed to a point updates it, and the counts agree", async () => {
    const s = await sessionOf();
    const [r1, r2] = s.rows;
    const dec: SamplingDecisions = {
      [`sampling.row.${r1!.n}.attribute`]: { value: "Edited attribute one" },
      [`sampling.row.${r2!.n}.attribute`]: { value: "A brand new thing" },
      // A new point needs its process step as well.
      [`sampling.row.${r2!.n}.step`]: { value: s.fields.find((f) => f.row === r2!.n && f.column === "step")!.value },
    };
    const r = applySamplingImport(project, s, dec, { actor, content, syn, target: { kind: "update", planId: plan.id }, matches: { [r1!.n]: r1!.pointId!, [r2!.n]: MATCH_NEW } });
    expect(r.updated).toBe(1);
    expect(r.added).toBe(1);
    const after = r.project.sampling.plans[0]!;
    expect(after.points).toHaveLength(plan.points.length + 1);
    expect(after.points.find((p) => p.id === r1!.pointId)!.attribute).toBe("Edited attribute one");
    expect(after.points.at(-1)!.attribute).toBe("A brand new thing");
  });
});

describe("a document in another layout (rows 2, 10)", () => {
  const [stepA, stepB] = content.catalog.unitOperations.slice(0, 2).map((u) => u.label) as [string, string];
  const ctx3 = { syn, steps: content.catalog.unitOperations.map((u) => ({ key: u.key, label: u.label })), tests: samplingSuggestions.candidates };

  it("names each row with the document's own ID and does not list the ID column as unused", () => {
    const body = [
      p("Sampling plan (fictional)", "Title"),
      table([
        ["ID", "Process step", "Attribute", "Test", "Sample size", "When", "Type"],
        ["S1", stepA, "Fill volume", "Gravimetric check", "10 mL", "End", "Release"],
        ["S2", stepB, "Appearance", "Visual inspection", "20 mL", "Middle", "In-process"],
      ]),
    ].join("");
    const s = samplingSessionFromOther(readUpload(foreignDocx(body), "ids.docx"), ctx3);
    expect(s.rows.map((r) => r.label)).toEqual(["S1", "S2"]);
    expect(s.rows.map((r) => r.docId)).toEqual(["S1", "S2"]);
    expect(s.notUsed.join(" | ")).not.toMatch(/\bID\b/);
  });

  it("a typed process step that the project does not have is added to the new plan with the note", () => {
    const s = samplingSessionFromOther(readUpload(foreignDocx(foreignSamplingBodyXml(stepA, stepB)), "foreign.docx"), ctx3);
    const row = s.rows.find((r) => s.fields.some((f) => f.row === r.n && f.column === "attribute" && f.value === "Colour"))!;
    const step = s.fields.find((f) => f.row === row.n && f.column === "step")!;
    // The reason for the open step says that typing it in adds a step.
    expect(step.notUsedWhy ?? "").toMatch(/new process step/);
    const dec: SamplingDecisions = { [step.id]: { value: "Some step of our own" }, [`sampling.row.${row.n}.attribute`]: { value: "Colour" } };
    const r = applySamplingImport(project, s, dec, { actor, content, syn, target: { kind: "new", title: "Foreign" } });
    const made = r.project.sampling.plans.find((x) => x.id === r.planId)!;
    expect(made.steps.find((x) => x.label === "Some step of our own")?.notes).toContain(ADDED_STEP_NOTE);
    expect(made.points.map((x) => x.attribute)).toContain("Colour");
    expect(r.counts.taken).toBe(2);
  });
});

describe("the sampling plan does not contradict its own look (row 12)", () => {
  it("never says the built-in style only is used or that a template is not applied, in Word (builtin and template look) or in HTML", async () => {
    const dir = join(tmpdir(), "gap-docx-samples", "eou3a");
    mkdirSync(dir, { recursive: true });
    const doc = buildSamplingPlanDocument(content, project, plan, samplingSuggestions, { generatedAt: GENERATED_AT, appVersion: "0.0.0-test" });
    const t = await importTemplateFile("brightwater-template.docx", fixture("brightwater-template.docx"));
    const template = { name: "Brightwater Biologics (fictional)", version: "1.0", sha256: t.sha256, fileName: "brightwater-template.docx", bytes: t.bytes, analysis: t.analysis };
    for (const [file, mode] of [["sampling-plan-their-look.docx", "their_look"], ["sampling-plan-builtin.docx", "builtin"]] as const) {
      const out = await renderDocx({ doc, mode, generatedAt: GENERATED_AT, ...(mode === "their_look" ? { template } : {}) });
      const text = plainText(strictDocx(out.bytes));
      expect(text, file).not.toMatch(/built-in style only/i);
      expect(text, file).not.toMatch(/template is not applied/i);
      expect(text, file).toContain("The look of this document");
      writeFileSync(join(dir, file), out.bytes);
    }
    const html = renderHtml(doc);
    expect(html).not.toMatch(/built-in style only|template is not applied/i);
  });
});
