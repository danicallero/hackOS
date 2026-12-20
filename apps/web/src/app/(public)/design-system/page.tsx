"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PATTERN_SPECIMENS, viewOf } from "./doc-views";
import {
  DEFAULT_ENTRY,
  DESIGN_SYSTEM_ENTRIES,
  DESIGN_SYSTEM_GROUPS,
  type DesignSystemEntry,
} from "./registry";
import { designSystemHref } from "./samples";

/**
 * The living reference of the design system, laid out like a documentation
 * site: foundations and components documented with live values, then the page
 * patterns built from them with synthetic data (R51). Nothing here reads or
 * changes application data.
 */
export default function DesignSystemPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-shell lg:h-dvh lg:overflow-hidden">
      <PublicTopBar />
      <main
        id="main-content"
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

function entryName(entry: DesignSystemEntry, t: (key: MessageKey) => string) {
  return entry.label ? t(entry.label) : (entry.name ?? entry.id);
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
  return (
    <div
      className={cn(
        "grid gap-x-10 gap-y-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[14rem_minmax(0,1fr)]",
        !Specimen && "xl:grid-cols-[14rem_minmax(0,1fr)_12rem]",
      )}
    >
      <Sidebar current={entry.id} />
      <div
        key={entry.id}
        className="min-w-0 scroll-pt-2 space-y-6 lg:min-h-0 lg:overflow-y-auto lg:pr-2 lg:pb-16"
      >
        <header className="space-y-2">
          <h1 className="type-page-title">{t("designSystemTitle")}</h1>
          <h2 className="type-section-title">{name}</h2>
          {view?.purpose && <p className="text-muted-foreground">{t(view.purpose)}</p>}
          {entry.anatomy && <p className="type-meta">{t(entry.anatomy)}</p>}
        </header>
        {Specimen ? (
          // A screen shown inside the page: the frame bounds the specimen's own canvas.
          <Surface
            as="section"
            padding="none"
            aria-label={name}
            data-specimen={entry.id}
            className="bg-shell px-4 py-6 md:px-8"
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
          className="hidden min-h-0 overflow-y-auto xl:block"
        >
          <p className="type-meta mb-2">{t("designSystemOnThisPage")}</p>
          <ul className="space-y-1.5 border-l pl-3 text-sm">
            {view.anchors.map((anchor) => (
              <li key={anchor.id}>
                <a
                  href={`#${anchor.id}`}
                  className="text-muted-foreground hover:text-foreground focus-visible:text-foreground"
                >
                  {t(anchor.title)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

function Sidebar({ current }: { current: string }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const needle = query.trim().toLowerCase();
  const matches = (entry: DesignSystemEntry) =>
    !needle || entryName(entry, t).toLowerCase().includes(needle);
  const groups = DESIGN_SYSTEM_GROUPS.map((group) => ({
    ...group,
    entries: DESIGN_SYSTEM_ENTRIES.filter((entry) => entry.group === group.id && matches(entry)),
  })).filter((group) => group.entries.length > 0);
  return (
    <aside className="min-w-0 lg:min-h-0 lg:overflow-y-auto lg:pb-8">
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
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t("designSystemSearch")}
          placeholder={t("designSystemSearch")}
        />
        <nav aria-label={t("designSystemTitle")} className="max-h-64 overflow-y-auto lg:max-h-none">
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
