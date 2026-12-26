import { saveBlob } from "./download";

const CSV_BOM = "﻿";

/**
 * RFC 4180. A leading apostrophe stops staff-authored text running as a
 * spreadsheet formula.
 */
export function csvField(value: string): string {
  const safe = /^(?:\s*[=+\-@]|[\t\r])/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The BOM makes Excel read accents correctly. */
export function buildCsv(rows: string[][]): string {
  return `${CSV_BOM}${rows.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}

export function downloadCsv(filename: string, csv: string): void {
  saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), filename);
}

export function exportCsv(filename: string, rows: string[][]): void {
  downloadCsv(filename, buildCsv(rows));
}

/** RFC 4180, also with semicolons, as spreadsheets save it in Spanish. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const separator = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((value) => value !== "")) rows.push(row);
    row = [];
    field = "";
  };
  for (let at = 0; at < source.length; at += 1) {
    const char = source[at];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[at + 1] === '"') {
        field += '"';
        at += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(field);
      field = "";
    } else if (char === "\n") endRow();
    else if (char !== "\r") field += char;
  }
  endRow();
  return rows;
}
