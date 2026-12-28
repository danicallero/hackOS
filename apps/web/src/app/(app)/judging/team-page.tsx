"use client";

// H29-H39

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { useRef } from "react";
import { UnderlineNav } from "@/components/common/underline-nav";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { HoverHint } from "@/components/ui/tooltip";
import { useArrival } from "@/hooks/use-arrival";
import { useLocale } from "@/lib/i18n";
import type { QueueEntry } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { teamMembers } from "./project-panel";

export type DeskTab = "main" | "notes" | "project" | "queue";

/** Whose page this is, above both halves. */
export function TeamHeader({
  entry,
  where,
  back,
  onBack,
  links,
  actions,
}: {
  entry: QueueEntry;
  where: string;
  /** The team in the room, while the page is another one's. */
  back: QueueEntry | null;
  onBack: () => void;
  links: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { t } = useLocale();
  const name = useRef<HTMLHeadingElement>(null);
  const label = entryLabel(entry, t);
  useArrival(name, entry.id);
  return (
    <header className="shrink-0 space-y-1">
      <div className="text-muted-foreground flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {back ? (
          <Button variant="link" size="xs" flush="start" className="max-w-full" onClick={onBack}>
            <ArrowLeftIcon aria-hidden="true" />
            <span className="truncate">
              {t("judgingBackToTeam", { team: entryLabel(back, t) })}
            </span>
          </Button>
        ) : (
          <p>{where}</p>
        )}
        <ul aria-label={t("membersLabel")} className="contents">
          {teamMembers(entry).map(({ member, label: person }) => (
            <li
              key={member.userId ?? member.email}
              className="inline-flex items-center gap-(--space-related)"
            >
              <UserAvatar
                decorative
                name={person}
                userId={member.userId ?? undefined}
                image={member.image}
                className="size-5"
                enlarge="control"
              />
              {person}
            </li>
          ))}
        </ul>
      </div>
      {/* The links stay level with the first line of a long name. */}
      <div className="flex items-start justify-between gap-x-(--column-gap) gap-y-1 max-md:flex-col">
        <HoverHint text={label} whenCut>
          <h2 ref={name} className="type-page-title line-clamp-2 min-w-0 text-pretty wrap-anywhere">
            {label}
          </h2>
        </HoverHint>
        <div className="flex min-h-control shrink-0 flex-wrap items-center gap-x-(--space-within-section) gap-y-1 max-md:w-full max-md:justify-between">
          {links}
          {actions}
        </div>
      </div>
    </header>
  );
}

const SCROLLS = "min-h-0 flex-1 xl:-mx-1 xl:overflow-y-auto xl:px-1";

/**
 * The same two halves at every moment of the turn: what the judge looks things up in, and what they
 * fill in. With nobody to score, the project takes the second one.
 */
export function DeskHalves({
  wide,
  tab,
  onTab,
  main,
  notes,
  project,
  queue,
  queueCount,
}: {
  wide: boolean;
  /** `null` until the judge chooses one. */
  tab: DeskTab | null;
  onTab: (tab: DeskTab) => void;
  main?: { title: string; status?: React.ReactNode; body: React.ReactNode };
  notes?: React.ReactNode;
  project: React.ReactNode;
  queue: React.ReactNode;
  queueCount: number;
}) {
  const { t } = useLocale();
  const views = [
    main && !wide && { value: "main" as const, label: main.title, body: main.body },
    notes && { value: "notes" as const, label: t("privateNotesLabel"), body: notes },
    (main || !wide) && { value: "project" as const, label: t("projectLabel"), body: project },
    { value: "queue" as const, label: t("judgingQueue"), count: queueCount, body: queue },
  ].filter((view) => Boolean(view)) as {
    value: DeskTab;
    label: string;
    count?: number;
    body: React.ReactNode;
  }[];
  const first = main ? views[0]?.value : "queue";
  const open = views.find((view) => view.value === tab)?.value ?? first ?? "queue";
  const looksUp =
    views.length === 1 ? (
      <div className={SCROLLS}>{queue}</div>
    ) : (
      <Tabs
        {...judgingAnchor(JUDGING_ANCHORS.teams)}
        value={open}
        onValueChange={(next) => onTab(next as DeskTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <UnderlineNav
          label={t("judging")}
          value={open}
          onValueChange={onTab}
          items={views.map(({ body: _, ...item }) => item)}
        />
        {views.map((view) => (
          <TabsContent
            key={view.value}
            value={view.value}
            className={cn("@container flex flex-col pt-3 *:shrink-0", SCROLLS)}
          >
            {view.value === "main" && main?.status && (
              <div className="flex min-h-8 justify-end">{main.status}</div>
            )}
            {view.value === "queue" || view.value === "project" ? (
              <div>{view.body}</div>
            ) : (
              view.body
            )}
          </TabsContent>
        ))}
      </Tabs>
    );
  return (
    <div className="grid min-h-0 flex-1 gap-x-(--column-gap) max-xl:min-h-[50dvh] lg:grid-cols-2 xl:h-0 xl:grid-rows-[minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col xl:min-h-0">{looksUp}</div>
      {wide && (
        <div className="flex min-w-0 flex-col xl:min-h-0">
          <div
            className={cn(
              "flex shrink-0 items-center justify-between gap-3 shadow-[inset_0_-1px_0_var(--border)]",
              // Level with the tabs, or with the first list where there are none.
              views.length === 1 ? "h-10" : "h-control",
            )}
          >
            <h3 className="type-subheading">{main?.title ?? t("projectLabel")}</h3>
            {main?.status}
          </div>
          <div className={cn("@container flex flex-col pt-3 *:shrink-0", SCROLLS)}>
            {main?.body ?? project}
          </div>
        </div>
      )}
    </div>
  );
}
