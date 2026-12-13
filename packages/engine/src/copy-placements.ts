/*
 * Copy a template's heading set-up from one document to the other (ease-of-use pass 3, row 13).
 *
 * A template has ONE heading set-up per document: the gap assessment's "Heading placement" and the TRD's "Match your headings". They name different
 * content (gap sections and TRD pieces), so a copy can only carry what both documents have under the same stable id; the rest is listed for the
 * person to place by hand. The copy never invents a placement and never picks "replace or keep" for the person: it keeps the pick that was made.
 */

export interface PlacementIn {
  headingIndex: number;
  ids: readonly string[];
  existing?: string;
}

export interface PlacementOut {
  headingIndex: number;
  ids: string[];
  /** The pick carried over from the source; absent when nothing was copied under the heading. */
  existing?: string;
}

export interface CopyResult {
  placements: PlacementOut[];
  /** Ids that were copied, in the order of the headings. */
  copied: string[];
  /** Ids placed in the source that the other document has no piece for, in the order of the headings. They are not placed in the copy. */
  notCopied: string[];
}

/** `fits`: the ids the other document has. Anything else is listed in `notCopied`. */
export function copyPlacements(from: readonly PlacementIn[], fits: ReadonlySet<string>): CopyResult {
  const copied: string[] = [];
  const notCopied: string[] = [];
  const placements = from.map((p): PlacementOut => {
    const ids = p.ids.filter((id) => (fits.has(id) ? true : (notCopied.push(id), false)));
    copied.push(...ids);
    return ids.length && p.existing ? { headingIndex: p.headingIndex, ids, existing: p.existing } : { headingIndex: p.headingIndex, ids };
  });
  return { placements, copied, notCopied };
}
