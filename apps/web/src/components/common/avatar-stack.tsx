"use client";

import { PlainButton } from "@/components/common/plain-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { HoverHint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface StackPerson {
  key: string | number;
  userId?: string | number;
  name: string;
  image: string | null;
}

/** Several people in the space of a few; pressing it lists every name, on touch too. */
export function AvatarStack({
  people,
  label,
  max = 4,
  nested = false,
  className,
}: {
  people: StackPerson[];
  /** Who they are, such as "Speakers". */
  label: string;
  max?: number;
  /** Inside a link or button, which cannot hold another control. */
  nested?: boolean;
  className?: string;
}) {
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const names = people.map((person) => person.name).filter(Boolean);
  const name = names.length > 0 ? `${label}: ${names.join(", ")}` : label;
  const stack = cn("inline-flex items-center -space-x-(--space-related)", className);
  const photos = (
    <>
      {shown.map((person, index) => (
        <UserAvatar
          key={person.key}
          userId={person.userId}
          name={person.name}
          image={person.image}
          className="relative size-7 ring-2 ring-background"
          style={{ zIndex: shown.length - index + 1 }}
          decorative
        />
      ))}
      {rest > 0 && (
        <span
          aria-hidden="true"
          className="relative z-1 flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted pl-2 text-xs leading-none font-semibold text-foreground tabular-nums ring-2 ring-background"
        >
          +{rest}
        </span>
      )}
    </>
  );
  if (nested)
    return (
      <HoverHint text={name}>
        <span role="img" aria-label={name} className={stack}>
          {photos}
        </span>
      </HoverHint>
    );
  return (
    <Popover>
      <PopoverTrigger asChild>
        <PlainButton aria-label={name} className={cn("touch-target rounded-full", stack)}>
          {photos}
        </PlainButton>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto min-w-48" aria-label={label}>
        <ul className="max-h-64 space-y-2 overflow-y-auto">
          {people.map((person) => (
            <li key={person.key} className="flex items-center gap-2 text-sm">
              <UserAvatar
                userId={person.userId}
                name={person.name}
                image={person.image}
                className="size-7"
                decorative
              />
              <span className="min-w-0 break-words">{person.name}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
