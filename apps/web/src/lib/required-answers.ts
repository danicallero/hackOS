import type { TemplateField } from "./applications";

export function hasAnswer(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.values(value).some((part) => part);
  return true;
}

export function requiredProgress(fields: TemplateField[], values: Record<string, unknown>) {
  const required = fields.filter((field) => field.required);
  const done = required.filter((field) =>
    field.kind === "checkbox" ? values[field.key] === true : hasAnswer(values[field.key]),
  ).length;
  return { done, total: required.length };
}
