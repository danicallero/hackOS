import { z } from "zod";
import type { Translate } from "@/lib/i18n";

/** The minimum length mirrors the auth server. */
export function passwordSchema(t: Translate) {
  return z.string().min(8, t("atLeastEight"));
}
