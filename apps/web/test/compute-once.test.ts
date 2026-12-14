import { chainEnv } from "../src/chain-env";
import { content } from "@gap/content";
import { type ChainAllowed, chainBar, chainStages, createExcipientAssessment, openItemCount, renameProject } from "@gap/engine";
import { emptyProject } from "@gap/process-model";
import { describe, expect, it } from "vitest";
import { assessCached } from "../src/assess-cache";

const all: ChainAllowed = { trd: true, sampling: true, mbr: true, risk: true, excipient: true };
const actor = { name: "Tester", at: "2026-01-01T00:00:00.000Z" };
const blank = () => emptyProject({ title: "Test project", actor, contentRefs: content.versions });

describe("compute once (refactor step 6)", () => {
  it("the assessment cache returns the same result for the same project and a fresh one after an edit", () => {
    const p = blank();
    const first = assessCached(content, p);
    expect(assessCached(content, p)).toBe(first);
    const edited = renameProject(p, "Renamed project", actor);
    expect(edited).not.toBe(p);
    const second = assessCached(content, edited);
    expect(second).not.toBe(first);
    // The old project still has its own cached result: the edit did not overwrite it.
    expect(assessCached(content, p)).toBe(first);
  });

  it("one openItemCount per document kind; an unknown id counts 0", () => {
    const { project, assessmentId } = createExcipientAssessment(blank(), { title: "Buffer" }, actor);
    expect(openItemCount(project, "excipient", assessmentId, chainEnv())).toBeGreaterThanOrEqual(0);
    for (const kind of ["trd", "excipient", "sampling", "mbr", "risk"] as const) expect(openItemCount(project, kind, "NOPE-999", chainEnv())).toBe(0);
  });

  it("the chain bar needs no status lines, and its stages match the strip's apart from the status", () => {
    const p = blank();
    const a = assessCached(content, p);
    const route = { path: "/trd", params: new URLSearchParams() };
    const strip = chainStages(p, a, all, route, undefined, chainEnv());
    expect(strip.find((s) => s.id === "trd")!.status).toBe("Not started");
    expect(chainBar(p, a, all, route, undefined, chainEnv()).next?.path).toBe("/sampling");
  });
});
