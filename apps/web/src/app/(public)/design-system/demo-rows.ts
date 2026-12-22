import { useState } from "react";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** Rows an example can remove for real, with the Undo the product offers. */
export function useDemoRows<T extends { id: string }>(initial: readonly T[]) {
  const { t } = useLocale();
  const [rows, setRows] = useState<T[]>(() => [...initial]);
  function remove(ids: readonly string[]) {
    const before = rows;
    setRows((current) => current.filter((row) => !ids.includes(row.id)));
    toast.success(t("designSystemSampleRemoved"), {
      action: { label: t("undo"), onClick: () => setRows(before) },
    });
  }
  const update = (id: string, change: Partial<T>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  return { rows, setRows, remove, update };
}
