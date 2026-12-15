import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { buildDemoProject } from "@gap/engine";
import { content, demos } from "../../../content/index";
import { parseProject, projectSchema } from "../src/index";
import type { Project, ReviewDoc } from "../src/index";

/**
 * Review finding A3: the project shape is written twice, as the zod schema (what a file must look like to load) and as the
 * hand-written `Project` type (what the code is told it has). `parseProject` ends in `as Project`, so a field added to one and
 * not the other compiled fine and failed at run time. These checks make the two agree, in the type checker (a mismatch fails
 * `npm run typecheck`) and at run time (the demo projects survive a save and load unchanged).
 */
type Inferred = z.infer<typeof projectSchema>;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const yes = <T extends true>(): T | undefined => undefined;

// Everything except the place listed below must agree exactly, both ways.
type Checked<P> = Omit<P, "document" | "versionHistory">;
type DocumentChecked<P> = Omit<P extends { document: infer D } ? D : never, "archivedReview">;
yes<Same<Checked<Inferred>, Checked<Project>>>();
yes<Same<DocumentChecked<Inferred>, DocumentChecked<Project>>>();

// KNOWN difference 1 (deliberate): the archived reviewer records were retired in schema 1.10.0, so the schema keeps them as
// untyped JSON (`unknown[]`) while the type describes what they used to hold. The type is the narrower reading of the same data.
yes<Same<NonNullable<Project["document"]["archivedReview"]> extends NonNullable<Inferred["document"]["archivedReview"]> ? 1 : 0, 1>>();

// The version history agrees in full, including which documents a stage-review item may belong to. That list used to be
// typed out in the schema and left the excipient assessment out; it is now read from the document-kind list, so a new
// document with a stage review is accepted on load without a second edit.
type VHI = NonNullable<Inferred["versionHistory"]>;
type VHP = NonNullable<Project["versionHistory"]>;
yes<Same<VHI, VHP>>();
type ReviewItemDoc = VHI["reviews"][number]["items"][number]["doc"];
yes<Same<ReviewItemDoc, ReviewDoc>>();

describe("the project schema and the Project type agree (review finding A3)", () => {
  it.each(Object.keys(demos) as (keyof typeof demos)[])("the %s demonstration project survives a save and load unchanged", (id) => {
    const demo = buildDemoProject(content, demos[id]);
    expect(parseProject(JSON.parse(JSON.stringify(demo)))).toEqual(demo);
  });

  it("loads a stage review with an item for every document that can have one, the excipient assessment included", () => {
    const demo = buildDemoProject(content, demos[Object.keys(demos)[0] as keyof typeof demos]);
    const docs: ReviewDoc[] = ["gap", "trd", "sampling", "mbr", "risk", "excipient"];
    const project: Project = {
      ...demo,
      versionHistory: {
        entries: demo.versionHistory?.entries ?? [],
        reviews: [
          {
            id: "review-1", versionId: "version-1", versionLabel: "1", toStage: "Clinical", direction: "first-set",
            reason: "Stage set", at: "2026-12-14T10:00:00.000Z", by: "Reviewer",
            items: docs.map((doc) => ({ key: `${doc}-1`, doc, title: "Check the wording", before: "", after: "", check: "Read it", link: "/" })),
          },
        ],
      },
    };
    expect(parseProject(JSON.parse(JSON.stringify(project))).versionHistory?.reviews[0]?.items.map((i) => i.doc)).toEqual(docs);
  });
});
