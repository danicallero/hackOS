"use client";

import { DateTimeInput } from "@/components/common/datetime-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SCHEDULED = "scheduled";

/**
 * Canonical publication control for records the API can keep hidden: published,
 * hidden, or hidden until a date. Scheduling is one of the choices, not a
 * setting buried under "hidden", so it is found where the state is chosen.
 */
export function PublicationControls<TVisible extends string>({
  id,
  visibility,
  hiddenValue,
  publishedValue,
  hiddenLabel,
  publishedLabel,
  scheduledLabel,
  visibilityLabel,
  publishAtLabel,
  scheduled,
  publishAt,
  disabled = false,
  onVisibilityChange,
  onScheduledChange,
  onPublishAtChange,
}: {
  id: string;
  visibility: TVisible;
  hiddenValue: TVisible;
  publishedValue: TVisible;
  hiddenLabel: string;
  publishedLabel: string;
  scheduledLabel: string;
  visibilityLabel: string;
  publishAtLabel: string;
  scheduled: boolean;
  publishAt: string;
  disabled?: boolean;
  onVisibilityChange: (value: TVisible) => void;
  onScheduledChange: (scheduled: boolean) => void;
  onPublishAtChange: (value: string) => void;
}) {
  const isScheduled = visibility === hiddenValue && scheduled;
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor={`${id}-visibility`}>{visibilityLabel}</Label>
        <Select
          value={isScheduled ? SCHEDULED : visibility}
          disabled={disabled}
          onValueChange={(value) => {
            if (value === SCHEDULED) {
              onVisibilityChange(hiddenValue);
              onScheduledChange(true);
              return;
            }
            if (scheduled) onScheduledChange(false);
            onVisibilityChange(value as TVisible);
          }}
        >
          <SelectTrigger id={`${id}-visibility`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={publishedValue}>{publishedLabel}</SelectItem>
            <SelectItem value={hiddenValue}>{hiddenLabel}</SelectItem>
            <SelectItem value={SCHEDULED}>{scheduledLabel}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isScheduled && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-publish-at`}>{publishAtLabel}</Label>
          <DateTimeInput
            id={`${id}-publish-at`}
            value={publishAt}
            disabled={disabled}
            onChange={onPublishAtChange}
          />
        </div>
      )}
    </div>
  );
}
