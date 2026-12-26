import { EDITION_HEADER } from "@hackos/shared/editions";
import { cookies } from "next/headers";
import { api } from "@/lib/api";
import type { MessageKey, Translate } from "@/lib/i18n";
import { isLanguage, LANGUAGE_PREFERENCE_KEY } from "@/lib/locale";
import { MESSAGES } from "@/lib/messages";
import type { NativeProject } from "@/lib/native-projects";
import { VIEWED_EDITION_COOKIE } from "@/lib/viewed-edition";

export async function galleryContext() {
  const jar = await cookies();
  const edition = jar.get(VIEWED_EDITION_COOKIE)?.value || null;
  const preference = jar.get(LANGUAGE_PREFERENCE_KEY)?.value;
  const language = isLanguage(preference) ? preference : "es";
  const copy = MESSAGES[language];
  // Server pages cannot use the client i18n module; apiErrorText only needs flat key lookup.
  const t: Translate = (key: MessageKey) => (copy as Record<string, string>)[key] ?? key;
  return {
    language,
    copy,
    t,
    options: {
      cache: "no-store" as const,
      credentials: "include" as const,
      headers: {
        cookie: jar.toString(),
        // Edition viewed (docs/multi-edition-plan.md), mirrored from the client store.
        ...(edition ? { [EDITION_HEADER]: edition } : {}),
      },
    },
  };
}
/** H17, H60: the API re-evaluates audience and reveal policy on every read. */
export async function galleryProject(id: string) {
  const context = await galleryContext();
  const project = await api.get<NativeProject>(
    `/api/public/projects/${encodeURIComponent(id)}`,
    context.options,
  );
  return { ...context, project };
}
