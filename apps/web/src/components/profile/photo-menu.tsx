"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import type { ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";

/** #934 */
export function PhotoMenu({
  label,
  hasPhoto,
  disabled,
  onPick,
  onRemove,
  className,
  children,
}: {
  label: string;
  hasPhoto: boolean;
  disabled: boolean;
  onPick: () => void;
  onRemove: () => void;
  className?: string;
  /** What the trigger draws. */
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={label} disabled={disabled} className={className}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={onPick}>
          <UploadSimpleIcon aria-hidden="true" />
          {hasPhoto ? t("changePhoto") : t("uploadPhoto")}
        </DropdownMenuItem>
        {hasPhoto && (
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <TrashIcon aria-hidden="true" />
            {t("removePhoto")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
