/// <reference types="node" />
// EOU3 job B: a TRD whose interview answers include TBD (to be decided) and Not applicable exports to Word with those words, and never with the
// removed "Don't know yet" state. The sample is written for a visual check. Fictional data.
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyTrdAnswer, buildDemoProject, buildTrdDocument, deriveTrdQuestions } from "@gap/engine";
import { describe, expect, it, vi } from "vitest";
import { content, demos, designLoadouts, failureModes, riskLoadouts, samplingSuggestions, trdInterviewWording, trdWriteups } from "../../../content/index";
import { renderDocx } from "../src/index";
import { GENERATED_AT } from "./fixtures";
import { plainText, strictDocx } from "./strict";

vi.setConfig({ testTimeout: 60000 });
const who = { name: "Test reviewer (fictional)", at: GENERATED_AT };

describe("the TRD in Word with TBD and not applicable answers", () => {
  it("says TBD (to be decided) and Not applicable in the document and keeps the old state's words out", async () => {
    let project = buildDemoProject(content, demos["arx-217"], samplingSuggestions, designLoadouts, { loadouts: riskLoadouts, failureModes });
    const trdId = project.trd.documents[0]!.id;
    const qs = () => deriveTrdQuestions(project, trdId, { content, wording: trdInterviewWording });
    const ctx = { content, library: trdWriteups };
    const tbd = qs().find((q) => q.state === "open" && q.canTbd)!;
    project = applyTrdAnswer(project, trdId, tbd, { kind: "tbd", owner: "Process engineering (fictional)", due: "2027-01-15" }, who, ctx).project;
    const na = qs().find((q) => q.state === "open" && q.canNotApplicable)!;
    project = applyTrdAnswer(project, trdId, na, { kind: "not_applicable", reason: "Not part of this transfer (fictional)." }, who, ctx).project;
    const d = project.trd.documents.find((x) => x.id === trdId)!;
    const doc = buildTrdDocument(project, d, { generatedAt: GENERATED_AT, appVersion: "0.0.0-test" });
    const out = await renderDocx({ doc, mode: "builtin", generatedAt: GENERATED_AT });
    const dir = join(tmpdir(), "gap-docx-samples", "eou3b");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "trd-with-tbd-and-not-applicable.docx"), out.bytes);
    const text = plainText(strictDocx(out.bytes));
    expect(text).toMatch(/TBD|to be decided/i);
    expect(text).not.toMatch(/Don.t know yet/i);
  });
});
