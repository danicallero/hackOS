import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import type { RowAction } from "@/components/common/row-actions";
import type { Translate } from "@/lib/i18n";

/** The menu every catalog row shares: merge and delete. */
export function libraryRowActions(
  t: Translate,
  {
    merge,
    onDelete,
  }: {
    merge?: { label: string; onSelect: () => void };
    /** Omitted when the entry is in use and cannot be deleted. */
    onDelete?: () => void;
  },
): RowAction[] {
  const actions: RowAction[] = [];
  if (merge) {
    actions.push({ id: "merge", icon: <ArrowsMergeIcon aria-hidden="true" />, ...merge });
  }
  if (onDelete) {
    actions.push({
      id: "delete",
      label: t("deleteAction"),
      icon: <TrashIcon aria-hidden="true" />,
      onSelect: onDelete,
      destructive: true,
    });
  }
  return actions;
}
