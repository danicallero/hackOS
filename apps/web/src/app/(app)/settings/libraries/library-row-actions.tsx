import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import type { RowAction } from "@/components/common/row-actions";
import type { Translate } from "@/lib/i18n";

export function libraryRowActions(
  t: Translate,
  {
    onMerge,
    onDelete,
  }: {
    onMerge?: () => void;
    /** Omitted when the entry is in use and cannot be deleted. */
    onDelete?: () => void;
  },
): RowAction[] {
  const actions: RowAction[] = [];
  if (onMerge) {
    actions.push({
      id: "merge",
      label: t("mergeWith"),
      icon: <ArrowsMergeIcon aria-hidden="true" />,
      onSelect: onMerge,
    });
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
