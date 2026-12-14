/**
 * Issuing of record ids such as "EXA-001". Seven engine files each carried their own copy of the "highest number so
 * far plus one" loop; the number rule lives here once. Each caller still decides WHICH ids count as taken (the rows
 * on the project and the ids that only survive in the change log), because that scan differs per document kind.
 *
 * Ids are never reused: a caller passes the ids of deleted rows too, so a new row can never take the number of an old
 * one and make an old change-log entry point at a different record.
 */
export function nextId(prefix: string, taken: Iterable<string | undefined>, width = 3): string {
  const head = `${prefix}-`;
  let max = 0;
  for (const id of taken) {
    if (!id || !id.startsWith(head)) continue;
    const digits = id.slice(head.length);
    if (/^\d+$/.test(digits)) max = Math.max(max, Number(digits));
  }
  return `${head}${String(max + 1).padStart(width, "0")}`;
}
