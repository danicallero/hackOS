"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { DirectoryPicker } from "@/components/common/directory-picker";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { DirectoryDefinition, DirectoryEntry } from "./directory-definitions";

export function useDirectoryMerge(
  definition: DirectoryDefinition,
  onMerged: (removedId: number) => void,
) {
  const { t } = useLocale();
  const { collection, copy, path, pickerId } = definition;
  const [source, setSource] = useState<DirectoryEntry | null>(null);
  const [targetId, setTargetId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (entry: DirectoryEntry) => {
    setSource(entry);
    setTargetId("");
    setError(null);
  };

  async function merge() {
    if (!source || !targetId) {
      setError(t(copy.chooseToKeep));
      return;
    }
    if (targetId === String(source.id)) {
      setError(t(copy.chooseDifferent));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await api.post(`${path}/${source.id}/normalize`, { targetId: Number(targetId) });
      toast.success(t(copy.merged), { compactTitle: t(copy.mergedTitle) });
      setSource(null);
      onMerged(source.id);
    } catch (cause) {
      setError(apiErrorText(cause, t, t(copy.couldNotMerge)));
    } finally {
      setPending(false);
    }
  }

  return {
    open,
    dialog: (
      <AlertModal
        open={source !== null}
        onOpenChange={(next) => {
          if (!next && !pending) setSource(null);
        }}
        title={t(copy.mergeTitle)}
        description={source ? t(copy.mergeDescription, { name: source.name }) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t(copy.merge)}
        destructive
        pending={pending}
        onConfirm={merge}
      >
        <div className="space-y-2">
          <label htmlFor={pickerId} className="type-label">
            {t(copy.toKeep)}
          </label>
          <DirectoryPicker
            directory={collection}
            allowPropose={false}
            id={pickerId}
            value={targetId}
            onChange={(value) => {
              setTargetId(value);
              setError(null);
            }}
          />
          {error && <ContextualError message={error} />}
        </div>
      </AlertModal>
    ),
  };
}
