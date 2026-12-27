// CSV files for the admin's downloads

/** One value for a CSV file, safe to open in a spreadsheet. */
function csvCell(value) {
  let text = "";
  if (value instanceof Date) text = value.toISOString();
  else if (value && typeof value === "object" && typeof value.toHexString !== "function") {
    text = JSON.stringify(value);
  } else if (value != null) text = String(value);

  // A cell that starts like a formula would run in a spreadsheet (CSV injection): keep it as text
  if (/^(?:[\t\r\n]|\s*[=+\-@])/.test(text)) text = `'${text}`;

  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One line of `columns`, then one line for each row: an object with a value for each column. */
export function asCsv(columns, rows) {
  const lines = [columns.map(csvCell).join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column])).join(","));
  return lines.join("\r\n") + "\r\n";
}
