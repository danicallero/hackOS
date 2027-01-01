"use client";

import { brandShades } from "@hackos/shared/brand-colors";
import type { CSSProperties, ReactNode } from "react";
import { Emilia } from "@/components/common/emilia";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { DocSection, DoDont, type Guideline } from "./doc-kit";

const SHADES = brandShades({});
type Ground = "navy" | "paper" | "skyPlain" | "red" | "yellow";

/** A piece in miniature: always the shades of the brand, in the light and the dark theme. */
function Piece({
  ground,
  ink = "navy",
  wide = false,
  className,
  children,
}: {
  ground: Ground;
  ink?: Ground;
  wide?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative overflow-hidden font-display font-bold leading-none",
        wide ? "aspect-video w-72" : "aspect-4/5 w-44",
        className,
      )}
      style={
        {
          backgroundColor: SHADES[ground],
          color: SHADES[ink],
          "--muted": SHADES[ground === "navy" ? "seaFront" : "paper"],
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

/** The digits of a piece, drawn to its scale and not to the type scale of the interface. */
function Digits({
  height,
  className,
  children,
}: {
  height: number;
  className: string;
  children: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width="1"
      height={height}
      className={cn("absolute overflow-visible", className)}
    >
      <text y={height} fontSize={height / 0.74} fill="currentColor">
        {children}
      </text>
    </svg>
  );
}

/** Stands for the logo, which takes almost half the width. */
const Mark = ({ className }: { className?: string }) => (
  <span className={cn("absolute bottom-3 left-3 h-3 w-20 bg-current", className)} />
);

function Places({ many = false }: { many?: boolean }) {
  const { t } = useLocale();
  if (many) {
    return (
      <Piece ground="navy" ink="paper">
        <span className="absolute top-3 left-3 text-sm">{t("dsPieceDemoLeft")}</span>
        <span className="absolute top-9 left-3 text-sm">
          {t("dsPieceDemoPlaces", { count: 80 })}
        </span>
        <span className="absolute top-16 left-3 text-sm">{t("dsPieceDemoDate")}</span>
        <span className="absolute top-23 left-3 text-sm">{t("dsPieceDemoPlace")}</span>
        <Mark />
      </Piece>
    );
  }
  return (
    <Piece ground="navy" ink="paper">
      <span className="absolute top-3 left-3 text-base">{t("dsPieceDemoLeft")}</span>
      <span style={{ color: SHADES.yellow }}>
        <Digits height={92} className="bottom-10 left-2">
          80
        </Digits>
      </span>
      <Mark />
    </Piece>
  );
}

function Standing({ beside = false }: { beside?: boolean }) {
  return (
    <Piece ground="navy" ink="paper">
      {beside ? null : (
        <span
          className="absolute inset-x-0 bottom-0 h-10"
          style={{ backgroundColor: SHADES.seaFront }}
        />
      )}
      <span style={{ color: SHADES.yellow }}>
        <Digits height={beside ? 48 : 80} className={beside ? "top-4 left-3" : "bottom-10 left-3"}>
          80
        </Digits>
      </span>
      {beside ? (
        <>
          <Emilia eyes="open" className="absolute right-14 bottom-3 h-14 text-inherit" />
          <Emilia eyes="open" className="absolute right-3 bottom-3 h-14 text-inherit" />
        </>
      ) : (
        <Emilia eyes="open" className="absolute top-3 right-6 h-22 text-inherit" />
      )}
      <Mark className={beside ? "w-8" : undefined} />
    </Piece>
  );
}

const Tower = ({ className }: { className?: string }) => (
  <svg aria-hidden="true" viewBox="0 0 40 80" className={cn("absolute", className)}>
    <path d="M14 22h12l3 48H11zM15 12h10v8H15zM14 12l6-9 6 9z" fill={SHADES.skyPlain} />
    <path d="M13 34l14-6v7l-14 6zM12 52l16-7v7l-16 7z" fill="currentColor" />
    <path d="M0 80c4-10 14-12 24-12 8 0 16 2 16 12z" fill="currentColor" />
  </svg>
);

function List({ crowded = false }: { crowded?: boolean }) {
  return (
    <Piece ground="yellow">
      {["500", "300", "200"].map((figure, index) => (
        <span
          key={figure}
          className="absolute left-3"
          style={{ top: crowded ? 48 + index * 18 : 14 + index * 40 }}
        >
          <Digits height={crowded ? 10 : 26} className="top-0 left-0">
            {figure}
          </Digits>
        </span>
      ))}
      <Tower className={crowded ? "right-12 bottom-0 h-28" : "right-0 bottom-0 h-16"} />
      {crowded ? (
        <>
          <Tower className="top-2 left-14 h-10" />
          <Emilia eyes="open" className="absolute right-2 bottom-3 h-14 text-inherit" />
          <span
            className="absolute inset-x-0 bottom-0 h-3"
            style={{ backgroundColor: SHADES.seaFront }}
          />
        </>
      ) : null}
      <Mark className={crowded ? "bottom-5 w-8" : undefined} />
    </Piece>
  );
}

function Flat({ dressed = false }: { dressed?: boolean }) {
  const { t } = useLocale();
  const words = (
    <>
      <span className="absolute top-6 left-5 text-xs">{t("dsPieceDemoNotice")}</span>
      <Digits height={dressed ? 48 : 64} className="top-16 left-5">
        2.1
      </Digits>
    </>
  );
  if (!dressed) {
    return (
      <Piece ground="yellow">
        {words}
        <Mark className="left-5" />
      </Piece>
    );
  }
  return (
    <Piece ground="yellow">
      <span className="absolute inset-2 rounded-lg border-4" style={{ borderColor: SHADES.navy }} />
      {words}
      {["top-5 right-6", "top-16 right-9", "top-28 right-5", "bottom-12 left-9"].map((place) => (
        <span
          key={place}
          className={cn("absolute size-2 rotate-45", place)}
          style={{ backgroundColor: SHADES.red }}
        />
      ))}
      <span
        className="absolute bottom-5 left-5 rounded-full px-3 py-1 text-xs"
        style={{ backgroundColor: SHADES.navy, color: SHADES.paper }}
      >
        17:30
      </span>
    </Piece>
  );
}

function Wide({ stretched = false }: { stretched?: boolean }) {
  return (
    <Piece ground="skyPlain" wide>
      <Digits height={stretched ? 40 : 88} className={stretched ? "top-4 left-28" : "top-5 left-4"}>
        30
      </Digits>
      <Emilia
        eyes="open"
        className={cn(
          "absolute text-inherit",
          stretched ? "right-26 bottom-7 h-18" : "-right-10 -bottom-20 h-56",
        )}
      />
      <Mark className={stretched ? "left-28" : "left-4"} />
    </Piece>
  );
}

function Photo({ covered = false }: { covered?: boolean }) {
  const { t } = useLocale();
  return (
    <Piece ground={covered ? "skyPlain" : "navy"} ink="paper">
      <span
        className={cn("absolute inset-x-0 top-0", covered ? "bottom-0" : "h-32")}
        style={
          {
            backgroundColor: SHADES.skyPlain,
            color: SHADES.navy,
            "--muted": SHADES.paper,
          } as CSSProperties
        }
      >
        <Emilia
          eyes="open"
          className={cn("absolute bottom-0 left-3 text-inherit", covered ? "h-44" : "h-28")}
        />
        <Emilia
          eyes="open"
          className={cn("absolute right-3 bottom-0 text-inherit", covered ? "h-36" : "h-22")}
        />
      </span>
      <span className={cn("absolute left-3 text-base", covered ? "top-20" : "bottom-9")}>
        {t("dsPieceDemoPhoto")}
      </span>
      <Mark />
    </Piece>
  );
}

const RULES = [
  {
    id: "one-message",
    title: "dsPieceMessageTitle",
    rule: "dsPieceMessage",
    items: [
      {
        do: { text: "dsPieceMessageDo", demo: <Places /> },
        dont: { text: "dsPieceMessageDont", demo: <Places many /> },
      },
    ],
  },
  {
    id: "drawing",
    title: "dsPieceDrawingTitle",
    rule: "dsPieceDrawing",
    items: [
      {
        do: { text: "dsPieceDrawingDo", demo: <Standing /> },
        dont: { text: "dsPieceDrawingDont", demo: <Standing beside /> },
      },
    ],
  },
  {
    id: "place",
    title: "dsPiecePlaceTitle",
    rule: "dsPiecePlace",
    items: [
      {
        do: { text: "dsPiecePlaceDo", demo: <List /> },
        dont: { text: "dsPiecePlaceDont", demo: <List crowded /> },
      },
    ],
  },
  {
    id: "flat",
    title: "dsPieceFlatTitle",
    rule: "dsPieceFlat",
    items: [
      {
        do: { text: "dsPieceFlatDo", demo: <Flat /> },
        dont: { text: "dsPieceFlatDont", demo: <Flat dressed /> },
      },
    ],
  },
  {
    id: "photo",
    title: "dsPiecePhotoTitle",
    rule: "dsPiecePhoto",
    items: [
      {
        do: { text: "dsPiecePhotoDo", demo: <Photo /> },
        dont: { text: "dsPiecePhotoDont", demo: <Photo covered /> },
      },
    ],
  },
  {
    id: "formats",
    title: "dsPieceFormatsTitle",
    rule: "dsPieceFormats",
    items: [
      {
        do: { text: "dsPieceFormatsDo", demo: <Wide /> },
        dont: { text: "dsPieceFormatsDont", demo: <Wide stretched /> },
      },
    ],
  },
  {
    id: "different",
    title: "dsPieceDifferentTitle",
    rule: "dsPieceDifferent",
    items: [{ do: { text: "dsPieceDifferentDo" }, dont: { text: "dsPieceDifferentDont" } }],
  },
] as const satisfies readonly {
  id: string;
  title: MessageKey;
  rule: MessageKey;
  items: readonly Guideline[];
}[];

export const CAMPAIGN_PIECE_SECTIONS: readonly { id: string; title: MessageKey }[] = RULES.map(
  ({ id, title }) => ({ id, title }),
);

export function CampaignPiecesPage() {
  const { t } = useLocale();
  return (
    <div className="space-y-8">
      {RULES.map(({ id, title, rule, items }) => (
        <DocSection key={id} id={id} title={title}>
          <p className="max-w-prose text-pretty">{t(rule)}</p>
          <DoDont items={items} />
        </DocSection>
      ))}
    </div>
  );
}
