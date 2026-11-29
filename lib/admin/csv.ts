/** CSV cell with spreadsheet-formula injection neutralised (=, +, -, @, tab, CR prefixes). */
export function csvCell(value: unknown) {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replaceAll('"', '""')}"`;
}
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(",");
