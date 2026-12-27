"use client";

import { ListPlusIcon } from "@phosphor-icons/react/dist/csr/ListPlus";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { useLocale } from "@/lib/i18n";

export function GenerateQueuesAction({
  busy,
  planning,
  onGenerate,
}: {
  busy: boolean;
  /** Applying the plan is the main action then. */
  planning: boolean;
  onGenerate: () => void;
}) {
  const statusId = useId();
  const { t } = useLocale();

  return (
    <>
      <Button
        variant={planning ? "outline" : "default"}
        onClick={onGenerate}
        disabled={busy}
        aria-busy={busy}
        aria-describedby={busy ? statusId : undefined}
        loading={busy}
      >
        <ListPlusIcon aria-hidden="true" className="size-4" />
        {t("generateQueues")}
      </Button>
      {busy && (
        <Hint id={statusId} role="status">
          {t("generatingQueues")}
        </Hint>
      )}
    </>
  );
}
