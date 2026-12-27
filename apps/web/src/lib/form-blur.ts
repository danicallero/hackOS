import type { Control, FieldValues } from "react-hook-form";

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (Object.getPrototypeOf(value) === Object.prototype)
    return Object.values(value as object).every(isBlank);
  return false;
}

/** Leaving an empty field is not a mistake yet: what is required is said on submit. */
export function skipsBlurCheck<T extends FieldValues, C, O>(
  control: Control<T, C, O>,
  value: unknown,
): boolean {
  return !control._formState.isSubmitted && isBlank(value);
}
