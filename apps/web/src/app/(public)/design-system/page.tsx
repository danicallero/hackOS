"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { PageTitle } from "@/components/common/page-title";
import { SearchField } from "@/components/common/search-field";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { Button } from "@/components/ui/button";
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
import { entryName } from "./doc-kit";
import { PATTERN_SPECIMENS, viewOf } from "./doc-views";
import { designSystemHref } from "./samples";

/** Specimens use synthetic data; nothing here reads or changes application data. */
export default function DesignSystemPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:h-dvh lg:overflow-hidden">
      <PublicTopBar />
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
            <Button asChild variant="outline">
              <Link href={designSystemHref(entry.id)}>{name}</Link>
            </Button>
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
          <p className="type-meta">{t("designSystemTitle")}</p>
          <h1 className="type-page-title">{name}</h1>
          {view?.purpose && <p className="text-muted-foreground">{t(view.purpose)}</p>}
          {entry.anatomy && <p className="type-meta">{t(entry.anatomy)}</p>}
          {view && view.anchors.length > 0 && (
            <nav aria-label={t("designSystemOnThisPage")} className="overflow-x-auto xl:hidden">
              <ul className="flex gap-4 pb-1 text-sm whitespace-nowrap">
                <AnchorLinks anchors={view.anchors} />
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
      {view && view.anchors.length > 0 && (
        <nav
          aria-label={t("designSystemOnThisPage")}
          className="relative hidden min-h-0 overflow-y-auto xl:block"
        >
          <p className="type-meta mb-2">{t("designSystemOnThisPage")}</p>
          <ul className="space-y-1.5 border-l pl-3 text-sm">
            <AnchorLinks anchors={view.anchors} />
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

function searchTextOf(entry: DesignSystemEntry, t: (key: MessageKey) => string) {
  const group = DESIGN_SYSTEM_GROUPS.find((item) => item.id === entry.group);
  const purpose = viewOf(entry.id)?.purpose;
  return [
    entryName(entry, t),
    entry.id,
    entry.keywords,
    group && t(group.title),
    purpose && t(purpose),
  ]
    .filter(Boolean)
    .join(" ");
}

function Sidebar({ current }: { current: string }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new entry is what moves the list
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const groups = DESIGN_SYSTEM_GROUPS.map((group) => ({
    ...group,
    entries: DESIGN_SYSTEM_ENTRIES.filter(
      (entry) => entry.group === group.id && matchesSearch(searchTextOf(entry, t), query),
    ),
  })).filter((group) => group.entries.length > 0);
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
            <div key={group.id} className="mb-4">
              <p className="type-meta mb-1">{t(group.title)}</p>
              <ul>
                {group.entries.map((entry) => (
                  <li key={entry.id}>
                    <Link
                      href={designSystemHref(entry.id)}
                      onClick={() => setOpen(false)}
                      aria-current={entry.id === current ? "page" : undefined}
                      className={cn(
                        "block rounded-control px-2 py-1 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        entry.id === current && "bg-accent font-medium text-foreground",
                      )}
                    >
                      {entryName(entry, t)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
