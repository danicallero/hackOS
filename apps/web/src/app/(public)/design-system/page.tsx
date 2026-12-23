"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { PageTitle } from "@/components/common/page-title";
import { SearchField } from "@/components/common/search-field";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { LinkButton } from "@/components/ui/link-button";
import { Surface } from "@/components/ui/surface";
import {
  DEFAULT_ENTRY,
  DESIGN_SYSTEM_ENTRIES,
  DESIGN_SYSTEM_GROUPS,
  type DesignSystemEntry,
} from "@/lib/design-system-registry";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { matchesSearch } from "@/lib/search-text";
import { cn } from "@/lib/utils";
import { entryName, hasParts, partOf, useDocPart } from "./doc-kit";
import { COMPONENT_DOCS, PATTERN_SPECIMENS, viewOf } from "./doc-views";
import { designSystemHref } from "./samples";

/** Specimens use synthetic data; nothing here reads or changes application data. */
export default function DesignSystemPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:h-dvh lg:overflow-hidden">
      <PublicTopBar wide />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="mx-auto flex w-full max-w-screen-2xl flex-1 flex-col px-4 pt-6 pb-16 outline-none sm:px-6 lg:min-h-0 lg:pb-0"
      >
        <Suspense>
          <DesignSystemViews />
        </Suspense>
      </main>
    </div>
  );
}

function DesignSystemViews() {
  const { t } = useLocale();
  const requested = useSearchParams().get("view");
  const entry =
    DESIGN_SYSTEM_ENTRIES.find((item) => item.id === requested) ??
    DESIGN_SYSTEM_ENTRIES.find((item) => item.id === DEFAULT_ENTRY) ??
    DESIGN_SYSTEM_ENTRIES[0];
  const view = viewOf(entry.id);
  const { tab } = useDocPart();
  const doc = COMPONENT_DOCS[entry.id];
  const lead = DESIGN_SYSTEM_ENTRIES.find((item) => item.id === entry.family);
  // A component with parts shows one at a time.
  const anchors = (view?.anchors ?? []).filter(
    ({ id }) => !doc || !hasParts(doc) || partOf(id) === tab,
  );
  const Specimen = PATTERN_SPECIMENS[entry.id];
  const name = entryName(entry, t);
  if (requested && requested !== entry.id)
    return (
      <div className="grid gap-x-10 gap-y-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Sidebar current="" />
        <EmptyState
          art="lost"
          title={t("designSystemUnknownView")}
          action={
            <LinkButton variant="outline" href={designSystemHref(entry.id)}>
              {name}
            </LinkButton>
          }
        />
      </div>
    );
  return (
    <div
      className={cn(
        "grid gap-x-10 gap-y-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[14rem_minmax(0,1fr)]",
        !Specimen && "xl:grid-cols-[14rem_minmax(0,1fr)_12rem]",
      )}
    >
      <PageTitle title={name} />
      <Sidebar current={entry.id} />
      <div
        key={entry.id}
        className="relative min-w-0 scroll-pt-2 space-y-6 lg:min-h-0 lg:-ml-1 lg:overflow-y-auto lg:pr-2 lg:pb-16 lg:pl-1"
      >
        <header className="space-y-2">
          <p className="type-meta">
            {lead ? (
              <Link href={designSystemHref(lead.id)} className="underline underline-offset-4">
                {entryName(lead, t)}
              </Link>
            ) : (
              t("designSystemTitle")
            )}
          </p>
          <h1 className="type-page-title">{name}</h1>
          {view?.purpose && <p className="text-muted-foreground">{t(view.purpose)}</p>}
          {entry.anatomy && <p className="type-meta">{t(entry.anatomy)}</p>}
          {anchors.length > 0 && (
            <nav aria-label={t("designSystemOnThisPage")} className="overflow-x-auto xl:hidden">
              <ul className="flex gap-4 pb-1 text-sm whitespace-nowrap">
                <AnchorLinks anchors={anchors} />
              </ul>
            </nav>
          )}
        </header>
        {Specimen ? (
          <Surface
            as="section"
            padding="none"
            aria-label={name}
            data-specimen={entry.id}
            className="bg-background px-4 py-6 md:px-8"
          >
            <Specimen />
          </Surface>
        ) : (
          view?.body
        )}
      </div>
      {anchors.length > 0 && (
        <nav
          aria-label={t("designSystemOnThisPage")}
          className="relative hidden min-h-0 overflow-y-auto xl:block"
        >
          <p className="type-meta mb-2">{t("designSystemOnThisPage")}</p>
          <ul className="space-y-1.5 border-l pl-3 text-sm">
            <AnchorLinks anchors={anchors} />
          </ul>
        </nav>
      )}
    </div>
  );
}

function AnchorLinks({ anchors }: { anchors: readonly { id: string; title: MessageKey }[] }) {
  const { t } = useLocale();
  return anchors.map((anchor) => (
    <li key={anchor.id}>
      <a
        href={`#${anchor.id}`}
        className="text-muted-foreground hover:text-foreground focus-visible:text-foreground"
      >
        {t(anchor.title)}
      </a>
    </li>
  ));
}

function purposeOf(entry: DesignSystemEntry, t: (key: MessageKey) => string) {
  const purpose = viewOf(entry.id)?.purpose;
  return purpose ? t(purpose) : undefined;
}

function searchTextOf(entry: DesignSystemEntry, t: (key: MessageKey) => string) {
  const group = DESIGN_SYSTEM_GROUPS.find((item) => item.id === entry.group);
  return [
    entryName(entry, t),
    entry.id,
    entry.keywords,
    group && t(group.title),
    purposeOf(entry, t),
  ]
    .filter(Boolean)
    .join(" ");
}

function Sidebar({ current }: { current: string }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const navRef = useRef<HTMLElement>(null);
  const currentFamily = DESIGN_SYSTEM_ENTRIES.find((entry) => entry.id === current)?.family;
  // biome-ignore lint/correctness/useExhaustiveDependencies: arriving at a member opens its family
  useEffect(() => {
    setCollapsed((families) => families.filter((id) => id !== currentFamily));
  }, [current, currentFamily]);
  // Not scrollIntoView: Chromium moves the keyboard's starting point with it, so the first Tab
  // would skip "Skip to content".
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new entry is what moves the list
  useEffect(() => {
    const link = navRef.current?.querySelector('[aria-current="page"]')?.getBoundingClientRect();
    if (!link) return;
    for (const list of [navRef.current, navRef.current?.closest("aside")]) {
      if (!list || list.scrollHeight <= list.clientHeight) continue;
      const box = list.getBoundingClientRect();
      if (link.top < box.top) list.scrollTop += link.top - box.top;
      else if (link.bottom > box.bottom) list.scrollTop += link.bottom - box.bottom;
    }
  }, [current]);
  const found = DESIGN_SYSTEM_ENTRIES.filter((entry) =>
    matchesSearch(searchTextOf(entry, t), query),
  );
  // A member that matches keeps its family above it.
  const listed = DESIGN_SYSTEM_ENTRIES.filter(
    (entry) => found.includes(entry) || found.some((other) => other.family === entry.id),
  );
  const groups = DESIGN_SYSTEM_GROUPS.map((group) => ({
    ...group,
    entries: listed.filter((entry) => entry.group === group.id),
  })).filter((group) => group.entries.length > 0);
  const entryLink = (entry: DesignSystemEntry) => (
    <Link
      href={designSystemHref(entry.id)}
      onClick={() => setOpen(false)}
      aria-current={entry.id === current ? "page" : undefined}
      data-purpose={purposeOf(entry, t)}
      className={cn(
        "block min-w-0 flex-1 rounded-control px-1.5 py-1 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        entry.id === current && "bg-accent font-medium text-foreground",
      )}
    >
      {entryName(entry, t)}
    </Link>
  );
  return (
    <aside className="relative min-w-0 lg:-mx-1 lg:-mt-1 lg:min-h-0 lg:overflow-y-auto lg:px-1 lg:pt-1 lg:pb-8">
      <Button
        variant="outline"
        className="w-full justify-between lg:hidden"
        aria-expanded={open}
        aria-controls="design-system-navigation"
        onClick={() => setOpen(!open)}
      >
        {t("designSystemBrowse")}
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </Button>
      <div
        id="design-system-navigation"
        className={cn("space-y-4 lg:block", open ? "mt-4" : "hidden")}
      >
        <div className="z-sticky bg-background pb-3 lg:sticky lg:-top-1 lg:-mx-1 lg:-mt-1 lg:px-1 lg:pt-1">
          <SearchField label={t("designSystemSearch")} value={query} onValueChange={setQuery} />
        </div>
        <nav
          ref={navRef}
          aria-label={t("designSystemTitle")}
          className="relative max-h-64 overflow-y-auto lg:max-h-none lg:overflow-visible"
        >
          {groups.length === 0 && <p className="type-meta">{t("designSystemNoMatches")}</p>}
          {groups.map((group) => (
            <div key={group.id} data-group={t(group.title)} className="mb-4">
              <p className="type-meta mb-1">{t(group.title)}</p>
              <ul>
                {group.entries
                  .filter((entry) => !entry.family)
                  .map((entry) => {
                    const members = group.entries.filter((other) => other.family === entry.id);
                    const expanded = query !== "" || !collapsed.includes(entry.id);
                    const membersId = `design-system-family-${entry.id}`;
                    return (
                      <li key={entry.id}>
                        <div className="flex items-center">
                          {members.length > 0 ? (
                            <IconButton
                              variant="ghost"
                              size="icon-xs"
                              className="size-6 text-muted-foreground not-hover:aria-expanded:bg-transparent"
                              label={t("designSystemFamilyToggle", { name: entryName(entry, t) })}
                              aria-expanded={expanded}
                              aria-controls={membersId}
                              onClick={() =>
                                setCollapsed(
                                  expanded
                                    ? [...collapsed, entry.id]
                                    : collapsed.filter((id) => id !== entry.id),
                                )
                              }
                            >
                              <CaretDownIcon
                                aria-hidden="true"
                                className={cn(
                                  "size-3 transition-transform",
                                  !expanded && "-rotate-90",
                                )}
                              />
                            </IconButton>
                          ) : (
                            <span className="size-6 shrink-0" />
                          )}
                          {entryLink(entry)}
                        </div>
                        {members.length > 0 && (
                          <ul id={membersId} hidden={!expanded} className="ms-3 border-s ps-8">
                            {members.map((member) => (
                              <li key={member.id}>{entryLink(member)}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
