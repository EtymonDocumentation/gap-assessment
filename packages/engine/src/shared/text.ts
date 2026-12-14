/**
 * Small wording helpers that were copied into a dozen files. "1 item" / "2 items": the count is part of the text so a
 * sentence never reads "1 items".
 */
export function countOf(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Same as countOf; kept under both names because older call sites read better with "plural(n, 'row', 'rows')". */
export const plural = countOf;
