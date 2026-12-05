import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import type { RowAction } from "@/components/common/row-actions";
import type { Translate } from "@/lib/i18n";

/** The context actions every catalog row shares: edit, merge and delete. */
export function libraryRowActions(
  t: Translate,
  {
    editLabel = t("rename"),
    onEdit,
    merge,
    onDelete,
  }: {
    editLabel?: string;
    onEdit: () => void;
    merge?: { label: string; onSelect: () => void };
    /** Omitted when the entry is in use and cannot be deleted. */
    onDelete?: () => void;
  },
): RowAction[] {
  const actions: RowAction[] = [
    { id: "edit", label: editLabel, icon: <PencilIcon aria-hidden="true" />, onSelect: onEdit },
  ];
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
