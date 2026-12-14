import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { TemplateField } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** `university:<id>` / `degree:<id>` -> catalog name, for every id the answer facets mention. */
export function useCatalogueNames(
  facetValues: Record<string, string[]>,
  template: TemplateField[] | null,
): Record<string, string> {
  const { t } = useLocale();
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    const load = async () => {
      const found: Record<string, string> = {};
      await Promise.all(
        (["university", "degree"] as const).map(async (kind) => {
          const fields = (template ?? []).filter((field) => field.kind === kind);
          const ids = [...new Set(fields.flatMap((field) => facetValues[field.key] ?? []))];
          const key = kind === "university" ? "universities" : "degrees";
          // H13: bounded batches also resolve historical catalog selections.
          for (let start = 0; start < ids.length; start += 100) {
            const data = await api.get<Record<string, Array<{ id: number; name: string }>>>(
              `/api/public/${key}`,
              { query: { ids: ids.slice(start, start + 100).join(",") } },
            );
            for (const item of data[key] ?? []) found[`${kind}:${item.id}`] = item.name;
          }
        }),
      );
      if (active) setNames(found);
    };
    void load().catch((err) => {
      if (active) toast.error(apiErrorText(err, t, t("couldNotLoadResponses")));
    });
    return () => {
      active = false;
    };
  }, [facetValues, template, t]);
  return names;
}
