// Small Hours - A table as a CSV file that a spreadsheet can open without harm.

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let text = String(value);
  // A spreadsheet would run these as a formula. The apostrophe makes it plain text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(columns, rows) {
  const lines = [columns, ...rows.map(r => columns.map(c => r[c]))];
  // The mark at the start tells Excel that å, ä and ö are UTF-8.
  return `\uFEFF${lines.map(l => l.map(cell).join(',')).join('\r\n')}\r\n`;
}
