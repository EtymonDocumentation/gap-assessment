import { describe, expect, it } from "vitest";
import { buildDemoProject, copyPlacements, nearestAnchor, setGapUnplacedChoice, setTrdUnplacedChoice, trdHeadingPlan, withAddedBack, type UnplacedChoices } from "../src";
import { content, demos, designLoadouts, failureModes, riskLoadouts, samplingSuggestions, trdWriteups } from "../../../content/index";
const headings = [
  { index: 0, level: 1, text: "Scope", hasBody: false },
  { index: 1, level: 1, text: "Process", hasBody: false },
];
const unitIds = ["front", "intro", "scope", "acronyms", "process", "refs"];
const mapping = {
  headings: [
    { headingIndex: 0, headingText: "Scope", units: ["scope"], existing: "keep" as const },
    { headingIndex: 1, headingText: "Process", units: ["process"], existing: "keep" as const },
  ],
};

/** Every piece the TRD has lands somewhere or is named as left out: nothing disappears without being listed. */
function accounted(plan: ReturnType<typeof trdHeadingPlan>): string[] {
  return [...plan.slots.flatMap((s) => s.ids), ...plan.back, ...plan.leftOut].filter((id) => id !== "front")
    .sort();
}

describe("content with no heading (ease-of-use pass 3, row 4)", () => {
  it("with no choice nothing is lost silently: it is undecided, never 'chosen out'", () => {
    const plan = trdHeadingPlan({ headings, mapping, unitIds });
    expect(plan.undecided).toEqual(["intro", "acronyms", "refs"]);
    expect(plan.chosenOut).toEqual([]);
    expect(accounted(plan)).toEqual(unitIds.filter((id) => id !== "front").sort());
  });

  it("'end' puts the piece in the back list, 'out' marks it chosen, 'nearest' puts it under a heading", () => {
    const unplaced: UnplacedChoices = { intro: "nearest", acronyms: "end", refs: "out" };
    const plan = trdHeadingPlan({ headings, mapping, unitIds, unplaced });
    expect(plan.undecided).toEqual([]);
    expect(plan.back).toEqual(["acronyms"]);
    expect(plan.chosenOut).toEqual(["refs"]);
    expect(plan.leftOut).toContain("refs");
    // intro has nothing placed before it, so the nearest heading is the one after it (Scope).
    expect(plan.slots[0]!.ids).toEqual(["intro", "scope"]);
    expect(accounted(plan)).toEqual(unitIds.filter((id) => id !== "front").sort());
  });

  it("the old 'added back' list counts as 'end'", () => {
    expect(withAddedBack(undefined, ["refs"])).toEqual({ refs: "end" });
    expect(withAddedBack({ refs: "out" }, ["refs"])).toEqual({ refs: "out" });
  });

  it("nearest heading is the closest placed piece before, else after, else none", () => {
    const anchors = new Map([["b", 7]]);
    expect(nearestAnchor(["a", "b", "c"], anchors, "c")).toEqual({ key: 7, side: "before" });
    expect(nearestAnchor(["a", "b", "c"], anchors, "a")).toEqual({ key: 7, side: "after" });
    expect(nearestAnchor(["a", "c"], new Map(), "c")).toBeUndefined();
  });
});

describe("copy to the other document", () => {
  it("copies what fits and lists what did not", () => {
    const r = copyPlacements(
      [
        { headingIndex: 0, ids: ["a", "x"], existing: "keep" },
        { headingIndex: 1, ids: ["y"] },
      ],
      new Set(["a"]),
    );
    expect(r.copied).toEqual(["a"]);
    expect(r.notCopied).toEqual(["x", "y"]);
    expect(r.placements[0]).toEqual({ headingIndex: 0, ids: ["a"], existing: "keep" });
    expect(r.placements[1]!.ids).toEqual([]);
  });
});

describe("storing the choices", () => {
  const project = buildDemoProject(content, demos["syr-305"], samplingSuggestions, designLoadouts, { loadouts: riskLoadouts, failureModes }, undefined, { writeups: trdWriteups });
  const actor = { name: "Test", at: "2026-12-12T10:00:00.000Z" } as never;
  const id = project.trd.documents[0]!.id;

  it("a TRD choice is stored per template and piece, kept in step with the old 'added at the end' list, and can be taken back", () => {
    const a = setTrdUnplacedChoice(project, id, "tpl-1", "references", "end", "", actor);
    expect(a.trd.documents[0]!.unplacedChoices).toEqual({ "tpl-1": { references: "end" } });
    expect(a.trd.documents[0]!.addedBack).toContain("references");
    const b = setTrdUnplacedChoice(a, id, "tpl-1", "references", "out", "changed my mind", actor);
    expect(b.trd.documents[0]!.unplacedChoices).toEqual({ "tpl-1": { references: "out" } });
    expect(b.trd.documents[0]!.addedBack ?? []).not.toContain("references");
    // Another template is asked separately.
    expect(b.trd.documents[0]!.unplacedChoices?.["tpl-2"]).toBeUndefined();
    const c = setTrdUnplacedChoice(b, id, "tpl-1", "references", null, "", actor);
    expect(c.trd.documents[0]!.unplacedChoices).toBeUndefined();
    // The original project is never changed.
    expect(project.trd.documents[0]!.unplacedChoices).toBeUndefined();
  });

  it("a gap assessment choice is stored per template and block", () => {
    const a = setGapUnplacedChoice(project, "tpl-1", "block-a", "nearest");
    expect(a.document.unplacedChoices).toEqual({ "tpl-1": { "block-a": "nearest" } });
    expect(setGapUnplacedChoice(a, "tpl-1", "block-a", null).document.unplacedChoices).toBeUndefined();
  });
});
