import { chainEnv } from "../src/chain-env";
import { addExcipientLine, assess, buildDemoProject, type ChainAllowed, chainBar, chainStages, createExcipientAssessment, thenStep, trdOpenCount } from "@gap/engine";
import { content, demos, designLoadouts, failureModes, mbrLibrary, riskLoadouts, samplingSuggestions, trdWriteups } from "@gap/content";
import { emptyProject } from "@gap/process-model";
import { describe, expect, it } from "vitest";
import { stageOf } from "../src/routes";

const all: ChainAllowed = { trd: true, sampling: true, mbr: true, risk: true };
const blank = () => emptyProject({ title: "Test project", actor: { name: "Tester", at: "2026-01-01T00:00:00.000Z" }, contentRefs: content.versions });
// Building the demo takes a few seconds, so it is built once and shared (the tests only read it).
let cached: ReturnType<typeof buildDemoProject> | undefined;
const syr = () =>
  (cached ??= buildDemoProject(content, demos["syr-305"], samplingSuggestions, designLoadouts, { loadouts: riskLoadouts, failureModes }, { library: mbrLibrary }, { writeups: trdWriteups }));
const route = (path: string, q = "") => ({ path, params: new URLSearchParams(q) });

describe("the document chain", { timeout: 60_000 }, () => {
  it("lists six stages, all 'Not started' on an empty project, and none is marked required", () => {
    const p = blank();
    const stages = chainStages(p, assess(content, p), all, undefined, undefined, chainEnv());
    expect(stages.map((s) => s.id)).toEqual(["gap", "risk", "trd", "sampling", "mbr", "view"]);
    expect(stages.filter((s) => ["trd", "sampling", "mbr"].includes(s.id)).map((s) => s.status)).toEqual(["Not started", "Not started", "Not started"]);
    expect(stages.find((s) => s.id === "view")!.path).toBe("/mbr");
  });

  it("says the Process view is a tab of a batch record, not a document of its own (EOU-30)", () => {
    const empty = blank();
    expect(chainStages(empty, assess(content, empty), all, undefined, undefined, chainEnv()).find((s) => s.id === "view")!.status).toMatch(/tab of a batch record/);
    const p = syr();
    expect(chainStages(p, assess(content, p), all, undefined, undefined, chainEnv()).find((s) => s.id === "view")!.status).toBe("A tab of the batch record");
  });

  it("leaves out the stages of modules the account does not have", () => {
    const p = blank();
    const ids = chainStages(p, assess(content, p), { ...all, trd: false, mbr: false }, undefined, undefined, chainEnv()).map((s) => s.id);
    expect(ids).toEqual(["gap", "risk", "sampling"]);
  });

  it("marks the stage a route belongs to", () => {
    expect(stageOf("/register")).toBe("gap");
    expect(stageOf("/mbr/view")).toBe("view");
    expect(stageOf("/mbr/library")).toBeUndefined();
    // The risk page shows the strip (Tester D row 27) but is not a numbered stage; its library page is not in the chain at all.
    expect(stageOf("/risk")).toBe("risk");
    expect(stageOf("/risk/methods")).toBeUndefined();
  });

  it("the TRD's open items are ONE count: entries plus blank fields, the same in the chain strip as on the TRD page (EOU-14, EOU-15)", () => {
    const p = syr();
    const a = assess(content, p);
    const d = p.trd.documents[0]!;
    const count = trdOpenCount(p, d, content);
    expect(count.total).toBe(count.entries + count.blanks);
    const status = chainStages(p, a, all, undefined, undefined, chainEnv()).find((s) => s.id === "trd")!.status;
    expect(status).toBe(`${d.id}, ${count.total === 0 ? "no open items" : count.total === 1 ? "1 open item" : `${count.total} open items`}`);
  });

  it("derives status from the stored documents, and Next follows an existing link", () => {
    const p = syr();
    const a = assess(content, p);
    const rec = p.mbr.records[0]!;
    expect(chainStages(p, a, all, undefined, undefined, chainEnv()).find((s) => s.id === "trd")!.status).toMatch(/^TRD-001, /);
    const bar = chainBar(p, a, all, route("/mbr", `mbr=${rec.id}`), undefined, chainEnv());
    expect(bar.next).toMatchObject({ label: "Next: Process view", path: "/mbr/view", params: { mbr: rec.id } });
    if (rec.planId) expect(bar.back).toMatchObject({ path: "/sampling", params: { plan: rec.planId } });
    if (rec.planId) expect(chainBar(p, a, all, route("/sampling", `plan=${rec.planId}`), undefined, chainEnv()).next).toMatchObject({ path: "/mbr", params: { mbr: rec.id } });
    expect(chainBar(p, a, all, route("/mbr/view", `mbr=${rec.id}`), undefined, chainEnv()).next).toBeUndefined();
  });

  it("gives only the last gap step a chain Next, and offers the TRD as optional", () => {
    const p = blank();
    const a = assess(content, p);
    expect(chainBar(p, a, all, route("/interview"), undefined, chainEnv())).toEqual({});
    expect(chainBar(p, a, all, route("/document"), undefined, chainEnv())).toMatchObject({ next: { path: "/trd" }, hint: expect.stringContaining("Optional") });
  });

  it("proposes the first document that has nothing yet", () => {
    const p = blank();
    expect(thenStep(p, all)).toMatchObject({ label: "Start a TRD", path: "/trd" });
    expect(thenStep(p, { ...all, trd: false })).toMatchObject({ path: "/sampling" });
    expect(thenStep(syr(), all)).toMatchObject({ label: "Open the Process view" });
  });
});

describe("the risk assessment in the chain strip", () => {
  it("sits right after the gap assessment, and Back / Next skip it", () => {
    const p = blank();
    const stages = chainStages(p, assess(content, p), all, undefined, undefined, chainEnv());
    expect(stages.map((s) => s.id).slice(0, 3)).toEqual(["gap", "risk", "trd"]);
    expect(stages.find((s) => s.id === "risk")!.status).toBe("Not started");
    const bar = chainBar(p, assess(content, p), all, route("/trd"), undefined, chainEnv());
    expect(bar.back?.path).toBe("/document");
    expect(bar.next?.path).toBe("/sampling");
  });

  it("is left out when the account has no risk module", () => {
    const p = blank();
    expect(chainStages(p, assess(content, p), { ...all, risk: false }, undefined, undefined, chainEnv()).map((s) => s.id)).not.toContain("risk");
  });
});

describe("the excipient assessment in the chain strip", () => {
  it("is left out unless the account has it, and then sits beside the chain without a number", () => {
    const p = blank();
    expect(chainStages(p, assess(content, p), all, undefined, undefined, chainEnv()).map((s) => s.id)).not.toContain("excipient");
    const stages = chainStages(p, assess(content, p), { ...all, excipient: true }, undefined, undefined, chainEnv());
    expect(stages.map((s) => s.id)).toEqual(["gap", "risk", "excipient", "trd", "sampling", "mbr", "view"]);
    expect(stages.find((s) => s.id === "excipient")!.status).toBe("Not started");
    expect(stageOf("/excipient")).toBe("excipient");
    expect(stageOf("/excipient/library")).toBeUndefined();
  });

  it("says the assessment and its open items in the words every other page uses, and is never the Back or Next document", () => {
    let p = blank();
    p = createExcipientAssessment(p, { title: "Buffer excipients (fictional)" }, { name: "Tester", at: "2026-01-01T00:00:00.000Z" }).project;
    p = addExcipientLine(p, "EXA-001", { name: "Sucrose (fictional)", classKey: "stabiliser" }, { name: "Tester", at: "2026-01-01T00:00:00.000Z" }).project;
    const allowed = { ...all, excipient: true };
    const status = chainStages(p, assess(content, p), allowed, undefined, undefined, chainEnv()).find((s) => s.id === "excipient")!.status;
    expect(status).toMatch(/^EXA-001, \d+ open items?$/);
    const bar = chainBar(p, assess(content, p), allowed, route("/excipient", "excipient=EXA-001"), undefined, chainEnv());
    expect(bar).toEqual({});
    const trdBar = chainBar(p, assess(content, p), allowed, route("/trd"), undefined, chainEnv());
    expect(trdBar.back?.path).not.toBe("/excipient");
  });
});
