"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { overlayVariants } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Do and don't pairs show the open overlay, which cannot be mounted twice on one page. */
function Drawn({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div inert className={cn("w-full max-w-xs", className)}>
      {children}
    </div>
  );
}

export function DrawnDialog({
  title,
  description,
  confirm,
  destructive = false,
  fields = [],
  children,
}: {
  title: string;
  description?: string;
  confirm: string;
  destructive?: boolean;
  fields?: readonly string[];
  children?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Drawn className={cn(overlayVariants({ elevation: "modal" }), "space-y-4 p-(--inset-overlay)")}>
      <div className="space-y-1">
        <p className="type-section-title">{title}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {fields.map((field) => (
        <div key={field} className="space-y-2">
          <Label asChild>
            <span>{field}</span>
          </Label>
          <Input tabIndex={-1} aria-label={field} />
        </div>
      ))}
      {children}
      <div className="flex justify-end gap-2">
        <Button variant="outline">{t("cancel")}</Button>
        <Button variant={destructive ? "destructive" : "default"}>{confirm}</Button>
      </div>
    </Drawn>
  );
}

export function DrawnPanel({
  title,
  state,
  confirm,
  cancel = true,
  children,
}: {
  title: string;
  state?: ReactNode;
  confirm: string;
  cancel?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Drawn className={overlayVariants({ elevation: "modal" })}>
      <div className="flex items-center gap-3 border-b px-(--inset-overlay) py-(--inset-surface)">
        <p className="type-section-title">{title}</p>
        {state}
      </div>
      <div className="space-y-4 p-(--inset-overlay)">{children}</div>
      <div className="flex justify-end gap-2 border-t px-(--inset-overlay) py-(--inset-surface)">
        {cancel && <Button variant="outline">{t("cancel")}</Button>}
        <Button>{confirm}</Button>
      </div>
    </Drawn>
  );
}

export function DrawnMenu({
  elevation,
  children,
}: {
  elevation?: "floating" | "modal";
  children: ReactNode;
}) {
  return <Drawn className={cn(overlayVariants({ elevation }), "max-w-48 p-1")}>{children}</Drawn>;
}

export function DrawnMenuItem({
  destructive = false,
  children,
}: {
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex min-h-control items-center px-2 text-sm",
        destructive && "text-destructive",
      )}
    >
      {children}
    </p>
  );
}

export function DrawnTooltip({ children, target }: { children: ReactNode; target: ReactNode }) {
  return (
    <Drawn className="flex flex-col items-center gap-2">
      <p className="max-w-72 rounded-mark bg-foreground px-2 py-1 text-center type-label text-background">
        {children}
      </p>
      {target}
    </Drawn>
  );
}
