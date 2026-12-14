"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** The confirm-then-delete flow every catalog shares. */
export function useLibraryDelete<T extends { id: number }>({
  path,
  title,
  describe,
  deletedMessage,
  deletedTitle,
  errorMessage,
  onDeleted,
}: {
  /** Collection endpoint; the entry's id is appended. */
  path: string;
  title: string;
  describe: (row: T) => string;
  deletedMessage: string;
  deletedTitle: string;
  errorMessage: (error: unknown) => string;
  onDeleted: () => void;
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
      onDeleted();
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
        title={title}
        description={target ? describe(target) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteAction")}
        destructive
        pending={pending}
        onConfirm={remove}
      />
    ),
  };
}
