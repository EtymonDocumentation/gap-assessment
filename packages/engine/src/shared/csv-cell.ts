/** One CSV cell: neutralise spreadsheet formulas and quote it. Shared by the CSV exporters (gap, validation plan, change log, version compare). */
export function cell(v: string): string {
  // Neutralize spreadsheet formula injection and quote every cell.
  // Neutralise spreadsheet formulas; a bare negative number such as "-20" stays a number.
  const safe = /^[=+\-@\t\r]/.test(v) && !/^-\d+(\.\d+)?$/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}
