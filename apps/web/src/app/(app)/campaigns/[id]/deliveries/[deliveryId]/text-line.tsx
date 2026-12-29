"use client";

import type { CampaignDeliveryProblem } from "@hackos/shared/campaigns";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TextLength } from "../../text-length";
import { FieldProblems } from "./field-problems";

export function TextLine({
  id,
  label,
  value,
  max,
  problems = [],
  required = false,
  readOnly = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
  problems?: readonly CampaignDeliveryProblem[];
  required?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      <Input
        id={id}
        autoComplete="off"
        aria-required={required || undefined}
        aria-invalid={problems.length > 0 || value.length > max || undefined}
        aria-describedby={`${id}-note`}
        readOnly={readOnly}
        value={value}
        // The API refuses what is not one plain line, and a paste can carry a tab.
        onChange={(event) => onChange(event.target.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " "))}
      />
      <FieldNote id={id} problems={problems}>
        <TextLength length={value.length} max={max} />
      </FieldNote>
    </div>
  );
}

export function FieldNote({
  id,
  problems,
  children,
}: {
  id: string;
  problems: readonly CampaignDeliveryProblem[];
  children: ReactNode;
}) {
  return (
    <div id={`${id}-note`} className="grid gap-1 type-meta">
      <FieldProblems problems={problems} />
      {children}
    </div>
  );
}
