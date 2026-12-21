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
  label: string;
  icon: React.ReactNode;
  onSelect?: () => void;
  href?: string;
  destructive?: boolean;
  /** Only for a row's single immediate action that no icon names (revoke, undo). */
  showLabel?: boolean;
  disabled?: boolean;
  loading?: boolean;
  inline?: boolean;
}

/** docs/ui-standard.md §3: one inline action at most, then "⋯". */
export const MAX_ROW_ACTION_SLOTS = 2;

export function rowActionSlots(count: number): number {
  return Math.min(count, MAX_ROW_ACTION_SLOTS);
}

const mainTask = (action: RowAction) => Boolean(action.inline || action.showLabel);

export function tableRowActionSlots(actions: readonly RowAction[]): number {
  const inline = actions.some((action) => mainTask(action) && !action.destructive) ? 1 : 0;
  return inline + (actions.length > inline ? 1 : 0);
}

export function RowActions({
  actions,
  slots = MAX_ROW_ACTION_SLOTS,
  menuLabel,
  menuOnly = false,
  revealOnRowHover = false,
}: {
  actions: RowAction[];
  menuLabel?: string;
  menuOnly?: boolean;
  /** docs/ui-standard.md §3: "⋯" stays visible on touch, where there is no hover. */
  revealOnRowHover?: boolean;
  /** 1 puts every action in the menu. */
  slots?: number;
}) {
  const { t } = useLocale();
  // A destructive action never sits one click away in a row.
  const safe = menuOnly
    ? []
    : actions.filter((action) => !action.destructive && (!revealOnRowHover || mainTask(action)));
  const overflows = safe.length > slots || safe.length < actions.length;
  const inline = revealOnRowHover ? safe.slice(0, 1) : overflows ? safe.slice(0, slots - 1) : safe;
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
              className={cn(
                revealOnRowHover &&
                  !menuBusy &&
                  "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100",
              )}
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
