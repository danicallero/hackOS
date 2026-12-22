"use client";

import { BuilderList, BuilderRowMenu } from "@/components/common/builder-row";
import { fieldMeta } from "@/components/forms/field-editor/field-editor";
import { FieldKindIcon } from "@/components/forms/field-editor/field-kinds";
import type { TemplateField } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";

/** H11, H12: the platform owns these questions, so the builder only places them. */
export function LogisticsSectionRow({
  fields,
  index,
  count,
  dragHandle,
  onMove,
}: {
  fields: TemplateField[];
  index: number;
  count: number;
  dragHandle: React.ReactNode;
  onMove: (dir: -1 | 1) => void;
}) {
  const { t, language } = useLocale();
  return (
    <section aria-label={t("logistics")}>
      <div className="flex items-center gap-1 px-3 pb-3">
        {dragHandle}
        <h3 className="min-w-0 flex-1 text-base font-semibold">{t("logistics")}</h3>
        <BuilderRowMenu name={t("logistics")} index={index} count={count} onMove={onMove} />
      </div>
      <BuilderList>
        {fields.map((field) => (
          <div key={field.key} className="flex min-h-14 items-center gap-3 px-4 py-2">
            <FieldKindIcon kind={field.kind} className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="type-label wrap-anywhere">{field.label[language] || field.key}</div>
              <div className="text-muted-foreground text-xs">{fieldMeta(field, false, t)}</div>
            </div>
          </div>
        ))}
      </BuilderList>
    </section>
  );
}
