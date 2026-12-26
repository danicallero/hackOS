"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { ExclamationMarkIcon } from "@phosphor-icons/react/dist/csr/ExclamationMark";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const VARIANTS = {
  default: { tone: "text-info", icon: <ExclamationMarkIcon weight="bold" className="rotate-180" /> },
  destructive: { tone: "text-destructive", icon: <ExclamationMarkIcon weight="bold" /> },
  warning: { tone: "text-warning", icon: <WarningIcon weight="bold" /> },
  success: { tone: "text-success", icon: <CheckIcon weight="bold" /> },
};

/**
 * Icon, first line, action and dismiss share one axis: each trailing control gives back the height
 * it has over a line of text, so it never makes the message taller.
 */
export function Alert({
  variant = "default",
  icon,
  title,
  action,
  onDismiss,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  variant?: keyof typeof VARIANTS;
  /** Replaces the icon of the variant; its circle and colour stay. */
  icon?: React.ReactNode;
  title?: React.ReactNode;
  /** `AlertAction`, or a `LinkButton` with `ALERT_ACTION`. */
  action?: React.ReactNode;
  onDismiss?: () => void;
}) {
  const { t } = useLocale();
  // Only failures and cautions may interrupt a screen reader.
  const role = variant === "destructive" || variant === "warning" ? "alert" : "status";
  const { tone, icon: mark } = VARIANTS[variant];
  return (
    <div
      data-slot="alert"
      data-variant={variant}
      role={role}
      className={cn(
        "flex w-full min-w-0 items-start gap-3 rounded-surface bg-foreground/5 p-(--inset-compact) text-left text-sm text-foreground [--control-height-inline:--spacing(7)] forced-colors:border",
        className,
      )}
      {...props}
    >
      <span
        data-slot="alert-icon"
        aria-hidden="true"
        className={cn(
          "-my-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-current/20 [&>svg]:size-3.5",
          tone,
        )}
      >
        {icon ?? mark}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-3">
        <div className="min-w-0 flex-[1_1_var(--message-measure,14rem)] wrap-break-word text-pretty">
          {title && (
            <div data-slot="alert-title" className="font-medium">
              {title}
            </div>
          )}
          {children && (
            <div data-slot="alert-description" className={cn(title && "text-muted-foreground")}>
              {children}
            </div>
          )}
        </div>
        {action && (
          <div data-slot="alert-action" className="-my-1 flex flex-wrap gap-2">
            {action}
          </div>
        )}
      </div>
      {onDismiss && (
        <IconButton
          variant="ghost"
          size="icon-xs"
          label={t(variant === "destructive" ? "dismissError" : "dismissNotice")}
          onClick={onDismiss}
          className="touch-target -my-1 -mr-1"
        >
          <XIcon aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}

export const ALERT_ACTION = {
  variant: "outline",
  size: "xs",
  className: "touch-target",
} as const satisfies React.ComponentProps<typeof Button>;

export function AlertAction(
  props: Omit<React.ComponentProps<typeof Button>, "variant" | "size" | "className">,
) {
  return <Button type="button" {...props} {...ALERT_ACTION} />;
}
