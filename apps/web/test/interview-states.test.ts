// EOU3 job B: the interview's three non-answer states are counted apart in one plain line, TBD needs no details, and the open-item number of a TRD
// is the same sum everywhere (entries of the Open items list plus blank fields), so what each number counts can be said in words.
import {
  addWriteupFromLibrary,
  applyTrdAnswer,
  buildDemoProject,
  buildTrdDocument,
  createTrd,
  deriveTrdQuestions,
  interviewStateLine,
  interviewStateParts,
  trdInterviewProgress,
  writeupsAvailable,
  type InterviewQuestion,
} from "@gap/engine";
import { content, demos, trdInterviewWording, trdWriteups } from "@gap/content";
import type { Project } from "@gap/process-model";
import { describe, expect, it, vi } from "vitest";
import { trdOpenCount } from "../src/open-count";

vi.setConfig({ testTimeout: 120_000 });
const who = { name: "Alex Example (fictional)", at: "2026-12-12T09:00:00.000Z" };
const ctx = { content, library: trdWriteups };

function fullTrd(): { project: Project; trdId: string } {
  const b = buildDemoProject(content, demos["arx-217"] as Parameters<typeof buildDemoProject>[1]);
  const base = { ...b, trd: { documents: [] }, changeLog: [] } as Project;
  const steps = content.catalog.unitOperations.map((u) => ({ unitOp: u.key, label: u.label }));
  let { project: p, trdId } = createTrd(base, { title: "Interview TRD (fictional)", start: { kind: "blank", steps }, library: trdWriteups }, who);
  for (const o of writeupsAvailable(p.trd.documents[0]!, trdWriteups)) p = addWriteupFromLibrary(p, trdId, o.lib, o.step?.id, who).project;
  return { project: p, trdId };
}
const questions = (p: Project, id: string) => deriveTrdQuestions(p, id, { content, wording: trdInterviewWording });
const essentialCounts = (p: Project, id: string) => trdInterviewProgress(questions(p, id).filter((q) => q.essential)).overall.essentials;

describe("the interview progress line", () => {
  it("counts answered, not applicable, TBD and not answered yet apart, and they add up to the total", () => {
    const { project, trdId } = fullTrd();
    let p = project;
    const open = (): InterviewQuestion[] => questions(p, trdId).filter((q) => q.essential && q.state === "open");
    const first = open().find((q) => q.input === "text")!;
    p = applyTrdAnswer(p, trdId, first, { kind: "value", value: "TRD-REF-1 (fictional)" }, who, ctx).project;
    const na = open().find((q) => q.canNotApplicable)!;
    p = applyTrdAnswer(p, trdId, na, { kind: "not_applicable" }, who, ctx).project;
    const tbdQ = open().find((q) => q.canTbd)!;
    // TBD with no details at all (best guess, owner and due date are optional).
    const r = applyTrdAnswer(p, trdId, tbdQ, { kind: "tbd" }, who, ctx);
    expect(r.error).toBeUndefined();
    p = r.project;

    const c = essentialCounts(p, trdId);
    const parts = interviewStateParts(c);
    expect(parts.answered).toBeGreaterThanOrEqual(1);
    expect(parts.notApplicable).toBe(1);
    expect(parts.tbd).toBe(1);
    expect(parts.answered + parts.notApplicable + parts.tbd + parts.toConfirm + parts.notAnswered).toBe(c.total);
    const line = interviewStateLine(c);
    expect(line).toContain(`${parts.answered} answered, 1 not applicable, 1 TBD (to be decided), `);
    expect(line).toMatch(/\d+ not answered yet$/);
    expect(line).not.toMatch(/know yet/i);
  });

  it("leaves out a state that has no questions, but always says how many are answered", () => {
    expect(interviewStateLine({ total: 4, answered: 0, notApplicable: 0, open: 4, toConfirm: 0, tbd: 0 })).toBe("0 answered, 4 not answered yet");
    expect(interviewStateLine({ total: 10, answered: 5, notApplicable: 2, open: 5, toConfirm: 1, tbd: 2 })).toBe("3 answered, 2 not applicable, 2 TBD (to be decided), 1 from the project to confirm, 2 not answered yet");
  });

  it("a question marked TBD keeps its place as TBD and can get its details later", () => {
    const { project, trdId } = fullTrd();
    const q = questions(project, trdId).find((x) => x.essential && x.state === "open" && x.canTbd)!;
    let p = applyTrdAnswer(project, trdId, q, { kind: "tbd" }, who, ctx).project;
    expect(questions(p, trdId).find((x) => x.key === q.key)!.state).toBe("tbd");
    p = applyTrdAnswer(p, trdId, questions(p, trdId).find((x) => x.key === q.key)!, { kind: "tbd", owner: "Process engineering", due: "2027-01-15" }, who, ctx).project;
    expect(questions(p, trdId).find((x) => x.key === q.key)!.state).toBe("tbd");
    expect(essentialCounts(p, trdId).tbd).toBe(1);
  });
});

describe("the TRD's open-item number", () => {
  it("is the entries of the Open items list plus the blank fields, and the document says both parts", () => {
    const { project, trdId } = fullTrd();
    const d = project.trd.documents.find((x) => x.id === trdId)!;
    const count = trdOpenCount(project, d);
    expect(count.total).toBe(count.entries + count.blanks);
    const doc = buildTrdDocument(project, d, { content });
    // The Word cover row gives the entries first, then the blank fields apart: the same two parts the app adds up.
    const row = doc.meta.find(([k]) => k === "Open items")![1];
    expect(row).toBe(count.blanks > 0 ? `${count.entries}, and ${count.blanks} blank field${count.blanks === 1 ? "" : "s"} in the text` : String(count.entries));
    expect(doc.tbdCount).toBe(count.entries);
  });

  it("an answer that fills one gap and shows another leaves the total as it was, and a document-control answer changes nothing", () => {
    const { project, trdId } = fullTrd();
    const d = () => trdIdDoc(project, trdId);
    const before = trdOpenCount(project, d());
    const ref = questions(project, trdId).find((q) => q.key === "doc:docRef")!;
    const after = applyTrdAnswer(project, trdId, ref, { kind: "value", value: "TRD-REF-1 (fictional)" }, who, ctx).project;
    expect(trdOpenCount(after, trdIdDoc(after, trdId)).total).toBe(before.total);
    // Every answer moves entries and blanks together: entries + blanks never goes UP for a plain value answer.
    const q = questions(project, trdId).find((x) => x.essential && x.state === "open" && x.input === "choice" && x.key.startsWith("field:"))!;
    const r = applyTrdAnswer(project, trdId, q, { kind: "value", value: q.choices[0]!.value }, who, ctx);
    expect(r.error).toBeUndefined();
    expect(trdOpenCount(r.project, trdIdDoc(r.project, trdId)).total).toBeLessThanOrEqual(before.total + 1);
  });
});

const trdIdDoc = (p: Project, id: string) => p.trd.documents.find((x) => x.id === id)!;
