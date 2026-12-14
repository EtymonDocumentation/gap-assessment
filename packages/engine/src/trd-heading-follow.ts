import type { TrdDocument } from "@gap/process-model";

// Pure rule, kept out of the UI so it can be tested without React. The library's templates are handed in (the web store loads them).

/** What the decision needs to know of a stored template: its id, whether it has a match for a TRD, and the headings it was read from. */
export interface FollowTemplate {
  id: string;
  trdMapping?: unknown;
  analysis: { outline: readonly unknown[] };
}

/**
 * Whether the TRD interview follows the headings of the user's own Word template (M15, job 3A), and with which template. The interview follows
 * them only when the TRD's Word choice is "A template's headings", the template is in the library and it has a match for the TRD. Every other
 * case is named here, so the interview can say in plain words why it is in Cascade's own order and what to do (nothing is lost in any of them:
 * the order is only a way of asking, and the answers are stored on the TRD).
 */
export type HeadingFollow<T extends FollowTemplate = FollowTemplate> =
  /** The TRD does not use "A template's headings": the interview is in Cascade's own order, nothing to say. */
  | { status: "off" }
  /** The library is still loading. Cascade's own order for the moment, no notice (it would flash and go). */
  | { status: "loading" }
  /** The TRD names a template that is not in the library any more (the name as it was stored). */
  | { status: "missing"; templateName: string }
  /** The template is there but has no match for the TRD yet (or no headings to match). */
  | { status: "no_match"; template: T }
  /** The template is there and matched: the interview follows its headings. */
  | { status: "headings"; template: T };

/** Says which of the cases above the TRD is in, given the library's templates and whether the library has loaded. */
export function headingFollowOf<T extends FollowTemplate>(d: TrdDocument, items: readonly T[], ready: boolean): HeadingFollow<T> {
  const choice = d.templateChoice;
  if (choice?.kind !== "mapped" || !choice.templateId) return { status: "off" };
  if (!ready) return { status: "loading" };
  const template = items.find((t) => t.id === choice.templateId);
  if (!template) return { status: "missing", templateName: choice.templateName ?? "the template" };
  return !template.trdMapping || template.analysis.outline.length === 0 ? { status: "no_match", template } : { status: "headings", template };
}
