"use client";

import { useEffect, useState } from "react";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Code, DocSection, Sample } from "./doc-kit";
import { type ColourToken, colourGroups, readTheme } from "./theme-colours";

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
        "grid scroll-mt-20 grid-cols-2 items-center gap-x-4 gap-y-2 border-b py-2",
        COLUMNS,
      )}
    >
      <div className="max-sm:col-span-2">
        <Code>{token.name}</Code>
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

/** H72: holds no colour and no list of colours. Everything here comes from `styles/theme.css`. */
export function ColourPage() {
  const [groups, setGroups] = useState<ReturnType<typeof colourGroups>>([]);
  useEffect(() => setGroups(colourGroups(readTheme(document.styleSheets))), []);
  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <DocSection key={group.id} id={group.id} title={group.title}>
          <div>
            <ColourHeadings derived={group.tokens.some((token) => token.from.length > 0)} />
            <ul>
              {group.tokens.map((token) => (
                <ColourRow key={token.name} token={token} />
              ))}
            </ul>
          </div>
        </DocSection>
      ))}
    </div>
  );
}
