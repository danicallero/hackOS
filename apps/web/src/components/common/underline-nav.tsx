"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import Link from "next/link";
import { Tabs as TabsPrimitive } from "radix-ui";
import { type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { CountChip } from "@/components/common/count-chip";
import { Dot } from "@/components/common/dot";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useEdgeFade } from "@/hooks/use-edge-fade";
import { useSlidingMark } from "@/hooks/use-sliding-mark";
import { useLocale } from "@/lib/i18n";
import { replaceUrlInPlace } from "@/lib/url-tab";
import { cn } from "@/lib/utils";

interface ItemBase {
  label: string;
  count?: number;
  badge?: ReactNode;
  unsaved?: boolean;
}

interface UnderlineNavLink extends ItemBase {
  href: string;
  current: boolean;
}

/** An in-page view; the nav must sit inside the `Tabs` root that owns the panels. */
interface UnderlineNavTab<V extends string = string> extends ItemBase {
  value: V;
}

type Props<V extends string> = { label: string; className?: string } & (
  | { items: readonly UnderlineNavLink[]; value?: never; onValueChange?: never }
  | { items: readonly UnderlineNavTab<V>[]; value: V; onValueChange: (value: V) => void }
);

const ITEM =
  "relative inline-flex h-control shrink-0 items-center justify-center gap-(--space-related) type-label whitespace-nowrap text-muted-foreground transition-colors duration-(--motion-instant) hover:text-foreground focus-visible:text-foreground focus-inset after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full hover:after:bg-border aria-[current=page]:text-foreground aria-[current=page]:after:bg-foreground data-[state=active]:text-foreground data-[state=active]:after:bg-foreground pointer-coarse:min-w-control [&_svg]:size-4 [&_svg]:shrink-0";
const NARROW = 768;

function ItemContent({ item }: { item: ItemBase }) {
  const { t } = useLocale();
  return (
    <>
      {item.label}
      {item.unsaved && (
        <>
          <Dot />
          <span className="sr-only">{t("unsavedChanges")}</span>
        </>
      )}
      {item.badge ?? (item.count ? <CountChip>{item.count}</CountChip> : null)}
    </>
  );
}

/** "More" repeats what the views it holds say; counts of different things are never added up. */
function MoreContent({ hidden }: { hidden: readonly ItemBase[] }) {
  const { t } = useLocale();
  const unsaved = hidden.some((item) => item.unsaved);
  const noted = !unsaved && hidden.some((item) => item.badge || item.count);
  return (
    <>
      {t("more")}
      {(unsaved || noted) && (
        <>
          <Dot tone={unsaved ? undefined : "neutral"} />
          <span className="sr-only">{t(unsaved ? "unsavedChanges" : "hiddenViewsNoted")}</span>
        </>
      )}
      <CaretDownIcon aria-hidden="true" />
    </>
  );
}

/**
 * Same-route views switch through the History API, which Next mirrors into `useSearchParams`. A
 * router navigation would show the route's loading fallback over the title, view row and record
 * until the payload returned (H55). Modified clicks still open a new tab.
 */
function switchInPlace(event: MouseEvent<HTMLAnchorElement>) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const target = new URL(event.currentTarget.href);
  if (target.origin !== window.location.origin || target.pathname !== window.location.pathname)
    return;
  event.preventDefault();
  // A `?…` href drops the fragment; the section the person was reading stays.
  if (!target.hash) target.hash = window.location.hash;
  replaceUrlInPlace(target);
}

/** Same-route views switch in place, so prefetching their payload is wasted. */
const sameRoute = (href: string) =>
  href.startsWith("?") ||
  (typeof window !== "undefined" && href.split("?")[0] === window.location.pathname);

const keyOf = (item: UnderlineNavLink | UnderlineNavTab) =>
  "href" in item ? item.href : item.value;

/** The only view switcher (docs/design/ui-standard.md §1, §3). */
export function UnderlineNav<V extends string = string>(props: Props<V>) {
  const { label, items, className } = props;
  const frame = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const chosen = useRef(false);
  const measure = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(items.length);
  const tabs = props.value !== undefined;
  const isCurrent = (item: UnderlineNavLink | UnderlineNavTab) =>
    "href" in item ? item.current : item.value === props.value;
  const currentIndex = items.findIndex(isCurrent);

  useEdgeFade(row);
  useSlidingMark(row, '[aria-current="page"], [data-state="active"]', "::after");

  useLayoutEffect(() => {
    const container = frame.current;
    const ruler = measure.current;
    if (!container || !ruler) return;
    const update = () => {
      if (window.innerWidth < NARROW) return setFit(items.length);
      const widths = [...ruler.children].map((child) => (child as HTMLElement).offsetWidth);
      const more = widths.pop() ?? 0;
      const available = container.clientWidth;
      if (available === 0) return setFit(items.length);
      const gap = Number.parseFloat(getComputedStyle(container).columnGap) || 0;
      const total = widths.reduce((sum, width, index) => sum + width + (index ? gap : 0), 0);
      if (total <= available) return setFit(items.length);
      let used = more;
      let count = 0;
      for (const width of widths) {
        if (used + width + gap > available) break;
        used += width + gap;
        count += 1;
      }
      setFit(Math.max(1, count));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [items]);

  // The row scrolls itself: Chromium's scrollIntoView also moves the keyboard's starting point,
  // so the first Tab would skip past "Skip to content".
  // biome-ignore lint/correctness/useExhaustiveDependencies: reveal when the current view changes.
  useLayoutEffect(() => {
    const container = row.current;
    if (!container || container.scrollWidth <= container.clientWidth) return;
    const current = container.querySelector<HTMLElement>(
      '[aria-current="page"], [data-state="active"]',
    );
    if (!current) return;
    const bounds = container.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    const fade = Number.parseFloat(getComputedStyle(container).scrollPaddingLeft) || 0;
    const before = item.left - bounds.left - fade;
    const after = item.right - bounds.right + fade;
    if (before < 0) container.scrollLeft += before;
    else if (after > 0) container.scrollLeft += after;
  }, [currentIndex]);

  const shownIndexes = items.map((_, index) => index).slice(0, fit);
  if (currentIndex >= fit && fit > 0) shownIndexes[fit - 1] = currentIndex;
  const hidden = items.filter((_, index) => !shownIndexes.includes(index));

  const renderItem = (item: UnderlineNavLink | UnderlineNavTab) =>
    "href" in item ? (
      <Link
        key={item.href}
        href={item.href}
        aria-current={item.current ? "page" : undefined}
        className={ITEM}
        prefetch={sameRoute(item.href) ? false : undefined}
        onClick={switchInPlace}
      >
        <ItemContent item={item} />
      </Link>
    ) : (
      <TabsPrimitive.Trigger key={item.value} value={item.value} className={ITEM}>
        <ItemContent item={item} />
      </TabsPrimitive.Trigger>
    );

  const shown = shownIndexes.map((index) => items[index]).map(renderItem);
  const overflow = hidden.length > 0 && (
    <DropdownMenu>
      <DropdownMenuTrigger className={ITEM}>
        <MoreContent hidden={hidden} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(event) => {
          if (!chosen.current) return;
          chosen.current = false;
          // The chosen view has moved into the row, where the arrows continue from it.
          const tab = row.current?.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
          if (!tab) return;
          event.preventDefault();
          tab.focus();
        }}
      >
        {hidden.map((item) =>
          "href" in item ? (
            <DropdownMenuItem key={item.href} asChild>
              <Link
                href={item.href}
                prefetch={sameRoute(item.href) ? false : undefined}
                onClick={switchInPlace}
              >
                <ItemContent item={item} />
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              key={item.value}
              onSelect={() => {
                chosen.current = true;
                props.onValueChange?.(item.value);
              }}
            >
              <ItemContent item={item} />
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const frameClass = "flex min-w-0 items-stretch gap-(--space-within-section)";
  const rowClass = cn(
    frameClass,
    "max-md:edge-fade overflow-x-auto overscroll-x-contain scrollbar-none [&::-webkit-scrollbar]:hidden",
  );

  return (
    <div
      data-slot="underline-nav"
      className={cn("relative min-w-0 shadow-[inset_0_-1px_0_var(--border)]", className)}
    >
      {tabs ? (
        <div ref={frame} className={frameClass}>
          <TabsPrimitive.List ref={row} aria-label={label} className={rowClass}>
            {shown}
          </TabsPrimitive.List>
          {overflow}
        </div>
      ) : (
        <nav aria-label={label} className="min-w-0">
          <div ref={frame} className={frameClass}>
            <div ref={row} className={rowClass}>
              {shown}
            </div>
            {overflow}
          </div>
        </nav>
      )}
      <div
        ref={measure}
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 flex h-0 overflow-hidden"
      >
        {items.map((item) => (
          <span key={keyOf(item)} className={ITEM}>
            <ItemContent item={item} />
          </span>
        ))}
        <span className={ITEM}>
          <MoreContent hidden={items} />
        </span>
      </div>
    </div>
  );
}
