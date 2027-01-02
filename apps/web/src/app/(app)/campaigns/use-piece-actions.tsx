"use client";

import type { CampaignPiece } from "@hackos/shared/campaigns";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { type ReactNode, useState } from "react";
import type { RowAction } from "@/components/common/row-actions";
import { useLocale } from "@/lib/i18n";
import { DeleteModal, pieceDeletion } from "./delete-modal";
import { usePieceStatus } from "./use-campaign-status";

/** What can be done with a design from any list. `modal` goes once beside the list. */
export function usePieceActions({
  onStatusChanged,
  onDeleted,
}: {
  onStatusChanged: () => void;
  onDeleted: () => void;
}): { actionsOf: (piece: CampaignPiece) => RowAction[]; modal: ReactNode } {
  const { t } = useLocale();
  const { pendingId, toggle } = usePieceStatus(onStatusChanged);
  const [deleting, setDeleting] = useState<CampaignPiece | null>(null);

  const actionsOf = (piece: CampaignPiece): RowAction[] => {
    const archived = piece.status === "archived";
    return [
      {
        id: "status",
        label: t(archived ? "restore" : "archive"),
        icon: archived ? (
          <ArrowUUpLeftIcon aria-hidden="true" />
        ) : (
          <ArchiveIcon aria-hidden="true" />
        ),
        loading: pendingId === piece.id,
        disabled: pendingId !== null,
        onSelect: () => void toggle(piece),
      },
      {
        id: "delete",
        label: t("deleteAction"),
        icon: <TrashIcon aria-hidden="true" />,
        destructive: true,
        onSelect: () => setDeleting(piece),
      },
    ];
  };
  const modal = (
    <DeleteModal
      deletion={deleting && pieceDeletion(deleting, () => void toggle(deleting))}
      onClose={() => setDeleting(null)}
      onDeleted={onDeleted}
    />
  );
  return { actionsOf, modal };
}
