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

// Everything except the two places listed below must agree exactly, both ways.
type Checked<P> = Omit<P, "document" | "versionHistory">;
type DocumentChecked<P> = Omit<P extends { document: infer D } ? D : never, "archivedReview">;
yes<Same<Checked<Inferred>, Checked<Project>>>();
yes<Same<DocumentChecked<Inferred>, DocumentChecked<Project>>>();

// KNOWN difference 1 (deliberate): the archived reviewer records were retired in schema 1.10.0, so the schema keeps them as
// untyped JSON (`unknown[]`) while the type describes what they used to hold. The type is the narrower reading of the same data.
yes<Same<NonNullable<Project["document"]["archivedReview"]> extends NonNullable<Inferred["document"]["archivedReview"]> ? 1 : 0, 1>>();

// KNOWN difference 2 (a real mismatch, reported, not changed here): the type lets a stage-review item belong to the excipient
// document, the schema's list of documents leaves it out, so such an item would be refused when the project is loaded.
// When the schema is fixed this line stops compiling: delete KNOWN difference 2 and use the full check on `reviews` instead.
type VHI = NonNullable<Inferred["versionHistory"]>;
type VHP = NonNullable<Project["versionHistory"]>;
yes<Same<VHI["entries"], VHP["entries"]>>();
yes<Same<VHI["removed"], VHP["removed"]>>();
type ReviewItemDoc = NonNullable<Inferred["versionHistory"]>["reviews"][number]["items"][number]["doc"];
yes<Same<Exclude<ReviewDoc, ReviewItemDoc>, "excipient">>();
yes<Same<Exclude<ReviewItemDoc, ReviewDoc>, never>>();

// The rest of a stage review agrees: everything except the item's document is the same both ways.
type StageReviewOf<P> = NonNullable<P extends { versionHistory?: infer V } ? V : never> extends { reviews: (infer R)[] } ? R : never;
type ItemOf<P> = StageReviewOf<P> extends { items: (infer I)[] } ? Omit<I, "doc"> : never;
yes<Same<Omit<StageReviewOf<Inferred>, "items">, Omit<StageReviewOf<Project>, "items">>>();
yes<Same<ItemOf<Inferred>, ItemOf<Project>>>();

describe("the project schema and the Project type agree (review finding A3)", () => {
  it.each(Object.keys(demos) as (keyof typeof demos)[])("the %s demonstration project survives a save and load unchanged", (id) => {
    const demo = buildDemoProject(content, demos[id]);
    expect(parseProject(JSON.parse(JSON.stringify(demo)))).toEqual(demo);
  });
});
