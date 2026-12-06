"use client";

import type { Icon } from "@phosphor-icons/react";
import { type MessageKey, useLocale } from "@/lib/i18n";

export interface WhyPoint {
  icon: Icon;
  title: MessageKey;
  body: MessageKey;
}

/** Opens an opt-in step: why the person might want it, in three short points, before any form. */
export function WhyIntro({ points }: { points: readonly WhyPoint[] }) {
  const { t } = useLocale();
  return (
    <ul className="space-y-5">
      {points.map(({ icon: PointIcon, title, body }) => (
        <li key={title} className="flex gap-4">
          <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
            <PointIcon aria-hidden weight="duotone" className="size-5" />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="font-medium">{t(title)}</p>
            <p className="text-muted-foreground max-w-prose text-sm text-pretty">{t(body)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
