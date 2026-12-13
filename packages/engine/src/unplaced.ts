/*
 * What happens to content that a template's headings have no place for (ease-of-use pass 3, row 4).
 *
 * Before this, such content was dropped from the Word file and labelled "left out by choice" although nobody had chosen. Now the person picks,
 * for each piece, one of three things, and nothing is picked for them: no entry = not chosen yet, and the Word download waits for the choice.
 * The same three words are used for the TRD (its pieces) and the gap assessment (its blocks), and the same rule finds the "nearest heading".
 */

export const UNPLACED_CHOICES = ["end", "nearest", "out"] as const;
export type UnplacedChoice = (typeof UNPLACED_CHOICES)[number];
/** One piece or block id to what was chosen for it. A missing id means "not chosen yet". */
export type UnplacedChoices = Readonly<Record<string, UnplacedChoice>>;

/** The words on the three options, in the app, the HTML and the Word file's notes. */
export const UNPLACED_LABEL: Record<UnplacedChoice, string> = {
  end: "Keep at the end",
  nearest: "Put under the nearest heading",
  out: "Leave out",
};

/** What the Word file says about content that was left out because the person chose it. */
export const UNPLACED_OUT_NOTE = "left out by choice";
/** What it says about content that has no heading and no choice (only possible when a file is made without the app's question). Never "by choice". */
export const UNPLACED_UNDECIDED_NOTE = "not placed under any heading and no choice was made for it";

/**
 * The heading key (anything: a heading index, a block id) that is nearest to a piece in the document's own order: the closest piece BEFORE it
 * that is placed under a heading, else the closest one AFTER it. `order` is the document order of every piece; `anchorOf` says where the placed
 * pieces are. Nothing placed anywhere = undefined (the caller says what happens then).
 */
export function nearestAnchor<K>(order: readonly string[], anchorOf: ReadonlyMap<string, K>, id: string): { key: K; side: "before" | "after" } | undefined {
  const at = order.indexOf(id);
  if (at < 0) return undefined;
  for (let i = at - 1; i >= 0; i--) {
    const k = anchorOf.get(order[i]!);
    if (k !== undefined) return { key: k, side: "before" };
  }
  for (let i = at + 1; i < order.length; i++) {
    const k = anchorOf.get(order[i]!);
    if (k !== undefined) return { key: k, side: "after" };
  }
  return undefined;
}

/**
 * The choices to use for one template: those stored, plus content chosen "at the end" the way it was before choices existed (`addedBack`).
 * A stored choice wins over the old list.
 */
export function withAddedBack(choices: UnplacedChoices | undefined, addedBack: readonly string[] | undefined): UnplacedChoices {
  const out: Record<string, UnplacedChoice> = {};
  for (const id of addedBack ?? []) out[id] = "end";
  return { ...out, ...(choices ?? {}) };
}

/** The ids with nothing chosen yet. */
export function undecidedOf(ids: readonly string[], choices: UnplacedChoices | undefined): string[] {
  return ids.filter((id) => !choices || choices[id] === undefined);
}
