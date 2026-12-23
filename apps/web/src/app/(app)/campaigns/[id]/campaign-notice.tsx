"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export interface NoticeAction {
  label: string;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/** Something about a record that the person decides on, with every way out beside it. */
export function CampaignNotice({
  title,
  children,
  urgent = false,
  actions = [],
}: {
  title: string;
  children?: ReactNode;
  /** Only when their text is not saved. */
  urgent?: boolean;
  actions?: NoticeAction[];
}) {
  return (
    <Alert variant={urgent ? "warning" : "default"}>
      {urgent ? <WarningIcon aria-hidden="true" /> : <InfoIcon aria-hidden="true" />}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="gap-3">
        {children && <p className="text-pretty">{children}</p>}
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {actions.map(({ label, ...action }) => (
              <Button key={label} type="button" variant="outline" {...action}>
                {label}
              </Button>
            ))}
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}
