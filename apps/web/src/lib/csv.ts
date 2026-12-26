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
