import type { FastifyReply } from "fastify";
import { contentDisposition } from "./http-headers.js";

// H54: a leading `=`, `+`, `-`, `@`, tab or CR makes a spreadsheet read the cell as a formula.
const FORMULA_START = /^(?:\s*[=+\-@]|[\t\r])/;
// Signed numbers and E.164 phones are values, not formulas.
const PLAIN_VALUE = /^(?:-?\d+(?:\.\d+)?|\+[1-9]\d{6,14})$/;

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (typeof v !== "number" && FORMULA_START.test(s) && !PLAIN_VALUE.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function recordsToCsv(header: string[], rows: Record<string, unknown>[]): unknown[][] {
  return rows.map((r) => header.map((h) => r[h]));
}

// Without the BOM, Excel decodes ñ and accents as Mac Roman.
export const CSV_BOM = "\uFEFF";

export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) lines.push(row.map(csvCell).join(","));
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}

// Exports carry personal data, so they are never cached.
export function sendCsv(reply: FastifyReply, filename: string, csv: string) {
  reply.header("content-type", "text/csv; charset=utf-8");
  reply.header("content-disposition", contentDisposition(filename));
  reply.header("cache-control", "private, no-store");
  return reply.send(csv);
}
