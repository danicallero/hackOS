import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { BRAND_SHARE } from "@/lib/brand-artwork";
import { isLanguage } from "@/lib/locale";
import { getShareCard, type ShareCard } from "@/lib/share-card";
import { decodeDestination } from "@/lib/share-destination";

const WIDTH = 1200;
const HEIGHT = 630;
const MARGIN = 72;
const TEXT_WIDTH = 780;
/**
 * The large mark enters from the right at full height: its top and bottom
 * strokes (the edges of its 431.4 x 378 box) run along the card's edges.
 */
const WATERMARK_LEFT = 868;
const WATERMARK_WIDTH = Math.round((HEIGHT * 431.4) / 378);

/** Statically rooted in public/, so the build does not trace the whole project. */
const publicFile = (file: string) => readFile(path.join(process.cwd(), "public", file));

/** The edition palette, from the one file a deployment restyles (docs/DESIGN.md § Branding). */
async function palette() {
  const css = await readFile(path.join(process.cwd(), "src/styles/theme.css"), "utf8");
  const token = (name: string) => {
    const value = new RegExp(`--brand-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1];
    if (!value) throw new Error(`theme.css does not define --brand-${name}`);
    return value;
  };
  return { ink: token("ink"), sky: token("blue"), paper: token("cream") };
}

/** The mark recolored, as the web does (components/common/brand.tsx). */
async function marks(ink: string, sky: string) {
  const svg = String(await publicFile(BRAND_SHARE.mark));
  const tinted = (color: string) =>
    `data:image/svg+xml;base64,${Buffer.from(
      svg.replace(/fill:\s*#[0-9a-fA-F]+/g, `fill:${color}`),
    ).toString("base64")}`;
  return { ink: tinted(ink), sky: tinted(sky) };
}

/** Sizes are picked by length so long names stay whole and short ones fill the card. */
function headlineSize(headline: string): number {
  if (headline.length <= 14) return 112;
  return headline.length <= 32 ? 88 : 64;
}

function Card({
  card,
  colors,
  mark,
}: {
  card: ShareCard;
  colors: Awaited<ReturnType<typeof palette>>;
  mark: Awaited<ReturnType<typeof marks>>;
}) {
  return (
    <div
      style={{
        backgroundColor: colors.paper,
        color: colors.ink,
        display: "flex",
        fontFamily: "Brand",
        height: HEIGHT,
        overflow: "hidden",
        position: "relative",
        width: WIDTH,
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: next/og requires a native image element. */}
      <img
        alt=""
        height={HEIGHT}
        src={mark.sky}
        style={{ left: WATERMARK_LEFT, position: "absolute", top: 0 }}
        width={WATERMARK_WIDTH}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: HEIGHT,
          justifyContent: "space-between",
          left: MARGIN,
          padding: `${MARGIN - 8}px 0 ${MARGIN}px`,
          position: "absolute",
          width: TEXT_WIDTH,
        }}
      >
        <div style={{ alignItems: "center", display: "flex", gap: 24 }}>
          {/* biome-ignore lint/performance/noImgElement: next/og requires a native image element. */}
          <img alt="" height={80} src={mark.ink} width={91} />
          {card.event && (
            <div style={{ display: "block", fontSize: 40, lineClamp: 1, maxWidth: 640 }}>
              {card.event}
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div
            style={{
              display: "block",
              fontSize: headlineSize(card.headline),
              fontWeight: 700,
              lineClamp: 3,
              lineHeight: 1.1,
            }}
          >
            {card.headline}
          </div>
          {card.detail && (
            <div
              style={{
                display: "block",
                fontSize: 36,
                lineClamp: 3,
                lineHeight: 1.35,
                whiteSpace: "pre-wrap",
              }}
            >
              {card.detail}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Link preview image. `to` is a destination of lib/share-destination; `v` only busts caches. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const lang = query.get("lang");
  const { card, available } = await getShareCard(
    isLanguage(lang) ? lang : "es",
    decodeDestination(query.get("to")),
  );
  const colors = await palette();
  const [mark, fonts] = await Promise.all([
    marks(colors.ink, colors.sky),
    Promise.all(
      BRAND_SHARE.fonts.map(async ({ src, weight }) => ({
        name: "Brand",
        weight,
        data: await publicFile(src),
      })),
    ),
  ]);
  return new ImageResponse(<Card card={card} colors={colors} mark={mark} />, {
    width: WIDTH,
    height: HEIGHT,
    fonts,
    headers: { "Cache-Control": available ? "public, max-age=3600" : "no-store" },
  });
}
