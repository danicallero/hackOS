"use client";

import { useEffect, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { contrastOf } from "./contrast";
import { Code, DocSection, DoDont, Sample, useComputedValue } from "./doc-kit";
import { COLOUR_USES, type ColourToken, colourGroups, readTheme } from "./theme-colours";

const COLUMNS = "sm:grid-cols-[15rem_8rem_8rem_minmax(0,1fr)]";
const THEMES = [
  ["light", "designSystemColLight"],
  ["dark", "designSystemColDark"],
] as const satisfies readonly (readonly ["light" | "dark", MessageKey])[];

/** A long jump lands among look-alike rows, so the destination flashes on every click. */
function flash(name: string) {
  const lit = { backgroundColor: "var(--accent)" };
  const plain = { backgroundColor: "transparent" };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(name.slice(2))?.animate(calm ? [lit, lit, plain] : [plain, lit, plain], {
    duration: calm ? 1500 : 600,
    iterations: calm ? 1 : 3,
  });
}

function ColourRow({ token }: { token: ColourToken }) {
  const { t } = useLocale();
  return (
    <li
      id={token.name.slice(2)}
      className={cn(
        "grid scroll-mt-6 grid-cols-2 items-center gap-x-4 gap-y-2 border-b py-2",
        COLUMNS,
      )}
    >
      <div className="space-y-0.5 max-sm:col-span-2">
        <Code>{token.name}</Code>
        {COLOUR_USES[token.name] && (
          <p className="text-sm text-pretty">{t(COLOUR_USES[token.name])}</p>
        )}
      </div>
      {THEMES.map(([theme, label]) => (
        <div key={theme}>
          <span className="sr-only">{t(label)}</span>
          <Sample
            className="size-8 rounded-control border"
            style={{ backgroundColor: `var(${token.name})` }}
            prop="backgroundColor"
            theme={theme}
          />
        </div>
      ))}
      {token.from.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 max-sm:col-span-2">
          <span className="type-meta sm:sr-only">{t("designSystemColFrom")}</span>
          {token.from.map((name) => (
            <a
              key={name}
              href={`#${name.slice(2)}`}
              onClick={() => flash(name)}
              className="underline underline-offset-4"
            >
              <Code>{name}</Code>
            </a>
          ))}
        </div>
      )}
    </li>
  );
}

function ColourHeadings({ derived }: { derived: boolean }) {
  const { t } = useLocale();
  return (
    <div
      aria-hidden="true"
      className={cn(
        "type-label grid gap-x-4 border-b py-2 text-muted-foreground max-sm:hidden",
        COLUMNS,
      )}
    >
      <span>{t("designSystemColToken")}</span>
      {THEMES.map(([theme, label]) => (
        <span key={theme}>{t(label)}</span>
      ))}
      {derived && <span>{t("designSystemColFrom")}</span>}
    </div>
  );
}

const PIECES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];
const CHART_RULES = [
  "designSystemChartRuleOrder",
  "designSystemChartRuleMax",
  "designSystemChartRuleGap",
] as const satisfies readonly MessageKey[];

function Pieces({ colours, className }: { colours: readonly string[]; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex h-8 w-full", className)}>
      {colours.map((colour, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a piece is its position.
        <span key={index} className={cn("flex-1", colour)} />
      ))}
    </div>
  );
}

function ChartRules() {
  const { t } = useLocale();
  return (
    <>
      <ul className="list-disc space-y-1.5 pl-5">
        {CHART_RULES.map((rule) => (
          <li key={rule}>{t(rule)}</li>
        ))}
      </ul>
      <DoDont
        items={[
          {
            do: {
              text: "designSystemChartDo",
              demo: <Pieces colours={PIECES} className="gap-1" />,
            },
            dont: {
              text: "designSystemChartDont",
              demo: <Pieces colours={[...PIECES, ...PIECES.slice(0, 3)]} />,
            },
          },
        ]}
      />
    </>
  );
}

const TEXT_TOKENS = [
  "foreground",
  "muted-foreground",
  "destructive",
  "success",
  "warning",
  "info",
] as const;
const SURFACE_TOKENS = ["background", "card", "popover", "muted", "accent"] as const;
const READABLE = 4.5;

function ContrastSample({
  text,
  surface,
  theme,
}: {
  text: string;
  surface: string;
  theme: "light" | "dark";
}) {
  const { t, language } = useLocale();
  const [ref, value] = useComputedValue(["color", "backgroundColor"]);
  const ratio = contrastOf(value);
  const legible = ratio >= READABLE;
  // Rounding 4.46 up would show a pair that fails as one that passes.
  const shown = (Math.floor(ratio * 10) / 10).toLocaleString(language);
  return (
    <span className={cn("inline-flex", theme)}>
      <span
        ref={ref}
        style={{ color: `var(--${text})`, backgroundColor: `var(--${surface})` }}
        className="flex min-h-8 min-w-14 items-center justify-center rounded-control border px-2 text-xs tabular-nums"
      >
        {legible ? (
          shown
        ) : (
          <span className="text-foreground">
            {shown}
            <span className="sr-only">, {t("dsColourPairsNoText")}</span>
            <span aria-hidden="true"> ×</span>
          </span>
        )}
      </span>
    </span>
  );
}

function ContrastPairs() {
  const { t } = useLocale();
  return (
    <>
      <p className="max-w-prose text-pretty">{t("dsColourPairsNote")}</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("designSystemColToken")}</TableHead>
            {SURFACE_TOKENS.map((surface) => (
              <TableHead key={surface}>
                <Code>{surface}</Code>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {TEXT_TOKENS.map((text) => (
            <TableRow key={text}>
              <TableCell>
                <Code>{text}</Code>
              </TableCell>
              {SURFACE_TOKENS.map((surface) => (
                <TableCell key={surface}>
                  <span className="flex gap-1">
                    <ContrastSample text={text} surface={surface} theme="light" />
                    <ContrastSample text={text} surface={surface} theme="dark" />
                  </span>
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

/** H72: holds no colour and no list of colours. Everything here comes from `styles/theme.css`. */
export function ColourPage() {
  const { t } = useLocale();
  const [groups, setGroups] = useState<ReturnType<typeof colourGroups>>([]);
  useEffect(() => setGroups(colourGroups(readTheme(document.styleSheets))), []);
  // The sections come after the first paint, too late for the browser to find the one in the address.
  useEffect(() => {
    if (groups.length > 0) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [groups]);
  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <DocSection key={group.id} id={group.id} title={group.title}>
          {group.use && <p className="max-w-prose text-pretty">{t(group.use)}</p>}
          <div>
            <ColourHeadings derived={group.tokens.some((token) => token.from.length > 0)} />
            <ul>
              {group.tokens.map((token) => (
                <ColourRow key={token.name} token={token} />
              ))}
            </ul>
          </div>
          {group.id === "charts" && <ChartRules />}
        </DocSection>
      ))}
      <DocSection id="pairs" title="dsColourPairsTitle">
        <ContrastPairs />
      </DocSection>
    </div>
  );
}
