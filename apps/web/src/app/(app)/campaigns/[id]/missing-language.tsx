"use client";

import type { Language } from "@hackos/shared/locale";
import type { MouseEvent } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { languageName, useLocale } from "@/lib/i18n";
import { focusTabPanel } from "./focus-tab-panel";

/** A language nobody has written, to start from another one or from nothing. */
export function MissingLanguage({
  title,
  description,
  written,
  canAdd,
  onAdd,
}: {
  title: string;
  description?: string;
  written: readonly Language[];
  canAdd: boolean;
  onAdd: (copiedFrom?: Language) => void;
}) {
  const { t } = useLocale();
  const add = (copiedFrom?: Language) => (event: MouseEvent<HTMLElement>) => {
    focusTabPanel(event.currentTarget);
    onAdd(copiedFrom);
  };
  return (
    <EmptyState
      inline
      art="list"
      title={title}
      description={description}
      action={
        canAdd && (
          <div className="flex flex-wrap justify-center gap-2">
            {written.map((other) => (
              <Button key={other} type="button" variant="outline" onClick={add(other)}>
                {t("campaignPieceCopyLanguage", { language: languageName(other) })}
              </Button>
            ))}
            <Button type="button" variant="outline" onClick={add()}>
              {t("campaignPieceBlankLanguage")}
            </Button>
          </div>
        )
      }
    />
  );
}
