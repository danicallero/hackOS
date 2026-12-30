"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export function useLibraryDelete<T extends { id: number }>({
  path,
  name,
  description,
  confirmLabel,
  deletedMessage,
  deletedTitle,
  errorMessage,
  onDeleted,
}: {
  /** The entry's id is appended. */
  path: string;
  name: (row: T) => string;
  description?: string;
  confirmLabel: string;
  deletedMessage: string;
  deletedTitle: string;
  errorMessage: (error: unknown) => string;
  onDeleted: (id: number) => void;
}) {
  const { t } = useLocale();
  const [target, setTarget] = useState<T | null>(null);
  const [pending, setPending] = useState(false);

  async function remove() {
    if (!target) return;
    setPending(true);
    try {
      await api.delete(`${path}/${target.id}`);
      toast.success(deletedMessage, { compactTitle: deletedTitle });
      setTarget(null);
      onDeleted(target.id);
    } catch (error) {
      toast.error(errorMessage(error), deletedTitle);
    } finally {
      setPending(false);
    }
  }

  return {
    request: setTarget,
    dialog: (
      <AlertModal
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title={t("deleteCategoryTitle", { name: target ? name(target) : "" })}
        description={description}
        cancelLabel={t("cancel")}
        confirmLabel={confirmLabel}
        destructive
        pending={pending}
        onConfirm={remove}
      />
    ),
  };
}
