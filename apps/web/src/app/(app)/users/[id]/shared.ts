import { formatEventDate } from "@/lib/datetime";
import type { Language, UserDetail } from "@/lib/types";

export function fullName(u: Pick<UserDetail, "name" | "surname" | "email">): string {
  return [u.name, u.surname].filter(Boolean).join(" ").trim() || u.email;
}

export function formatUserDate(value: string | Date, language: Language): string {
  return formatEventDate(value, language, "dayMonthTime");
}
