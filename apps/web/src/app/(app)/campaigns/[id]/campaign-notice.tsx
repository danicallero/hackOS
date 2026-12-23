"use client";

import type { ReactNode } from "react";
import { Alert, AlertAction } from "@/components/ui/alert";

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
    <Alert
      variant={urgent ? "warning" : "default"}
      title={title}
      action={
        actions.length > 0 &&
        actions.map(({ label, ...action }) => (
          <AlertAction key={label} {...action}>
            {label}
          </AlertAction>
        ))
      }
    >
      {children}
    </Alert>
  );
}
