"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLocale } from "@/lib/i18n";

export function InfoHint({
  label,
  children,
}: {
  /** The field or value it explains; the button reads "Help with {label}". */
  label: string;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          label={t("helpWith", { name: label })}
        >
          <InfoIcon aria-hidden="true" className="size-4" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="w-64 text-pretty text-sm">
        {children}
      </PopoverContent>
    </Popover>
  );
}
