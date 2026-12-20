"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { IconButton } from "@/components/common/icon-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface RowAction {
  id: string;
  /** Accessible name, hover title and menu text. */
  label: string;
  icon: React.ReactNode;
  onSelect?: () => void;
  /** Opens in a new tab instead of running `onSelect`. */
  href?: string;
  destructive?: boolean;
  /**
   * Visible text instead of an icon button. Only for a row's single action that
   * takes effect at once and that no icon names on its own (revoke, undo).
   */
  showLabel?: boolean;
  disabled?: boolean;
  loading?: boolean;
}

/** docs/ui-standard.md §3: one inline action at most, then "⋯". */
export const MAX_ROW_ACTION_SLOTS = 2;

export function rowActionSlots(count: number): number {
  return Math.min(count, MAX_ROW_ACTION_SLOTS);
}

/** The one context-action strip for table rows: icon buttons, then "⋯". */
export function RowActions({
  actions,
  slots = MAX_ROW_ACTION_SLOTS,
  menuLabel,
  menuOnly = false,
}: {
  actions: RowAction[];
  menuLabel?: string;
  menuOnly?: boolean;
  /** Fewer for narrow rows; 1 puts every action in the menu. */
  slots?: number;
}) {
  const { t } = useLocale();
  // A destructive action never sits one click away in a row; it lives in the menu.
  const safe = menuOnly ? [] : actions.filter((action) => !action.destructive);
  const overflows = safe.length > slots || safe.length < actions.length;
  const inline = overflows ? safe.slice(0, slots - 1) : safe;
  const menu = actions.filter((action) => !inline.includes(action));
  const menuBusy = menu.some((action) => action.loading);

  return (
    <div className="flex items-center justify-end gap-0.5">
      {inline.map((action) => {
        if (action.showLabel) {
          return (
            <Button
              key={action.id}
              type="button"
              variant="outline"
              className={cn(action.destructive && "text-destructive")}
              disabled={action.disabled}
              loading={action.loading}
              onClick={action.onSelect}
            >
              {action.label}
            </Button>
          );
        }
        const shared = {
          variant: "ghost" as const,
          size: "icon-xs" as const,
          label: action.label,
          className: cn(action.destructive && "text-destructive"),
          disabled: action.disabled,
          loading: action.loading,
        };
        return action.href ? (
          <IconButton key={action.id} {...shared} asChild>
            <a href={action.href} target="_blank" rel="noreferrer" aria-label={action.label}>
              {action.icon}
            </a>
          </IconButton>
        ) : (
          <IconButton key={action.id} {...shared} onClick={action.onSelect}>
            {action.loading ? null : action.icon}
          </IconButton>
        );
      })}
      {menu.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              variant="ghost"
              size="icon-xs"
              label={menuLabel ?? t("moreActions")}
              loading={menuBusy}
            >
              {menuBusy ? null : <DotsThreeIcon aria-hidden="true" />}
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {menu.map((action) => (
              <DropdownMenuItem
                key={action.id}
                variant={action.destructive ? "destructive" : "default"}
                disabled={action.disabled}
                onSelect={action.onSelect}
                asChild={Boolean(action.href)}
              >
                {action.href ? (
                  <a href={action.href} target="_blank" rel="noreferrer">
                    {action.icon}
                    {action.label}
                  </a>
                ) : (
                  <>
                    {action.icon}
                    {action.label}
                  </>
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
