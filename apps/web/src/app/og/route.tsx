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
const TEXT_WIDTH = 700;
const LOCKUP_HEIGHT = 80;
const { lockup, mark: brandMark } = BRAND_SHARE;
const LOCKUP_WIDTH = Math.round((LOCKUP_HEIGHT * lockup.width) / lockup.height);
/**
 * The large mark enters from the right at full height, so its top and bottom
 * strokes run along the card's edges, until half of its lighthouse shows.
 */
const WATERMARK_WIDTH = Math.round((HEIGHT * brandMark.width) / brandMark.height);
const WATERMARK_LEFT = Math.round(WIDTH - WATERMARK_WIDTH * brandMark.towerAxis);

/** Statically rooted in public/, so the build does not trace the whole project. */
const publicFile = (file: string) => readFile(path.join(process.cwd(), "public", file));

/** The edition palette, from the one file a deployment restyles (docs/design-web.md § Branding). */
async function palette() {
  const css = await readFile(path.join(process.cwd(), "src/styles/theme.css"), "utf8");
  const token = (name: string) => {
    const value = new RegExp(`--brand-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1];
    if (!value) throw new Error(`theme.css does not define --brand-${name}`);
    return value;
  };
  return { ink: token("ink"), sky: token("blue"), paper: token("cream") };
}

/** Brand SVGs recolored from the palette, as the web does (components/common/brand.tsx). */
async function tinted(file: string, color: string) {
  const svg = String(await publicFile(file)).replace(/fill:\s*#[0-9a-fA-F]+/g, `fill:${color}`);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** Sizes are picked by length so long names stay whole and short ones fill the card. */
function headlineSize(headline: string): number {
  if (headline.length <= 14) return 112;
  return headline.length <= 32 ? 88 : 64;
}

function Card({
  card,
  colors,
  art,
}: {
  card: ShareCard;
  colors: Awaited<ReturnType<typeof palette>>;
  art: { lockup: string; watermark: string };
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
        src={art.watermark}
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
        {/* biome-ignore lint/performance/noImgElement: next/og requires a native image element. */}
        <img alt="" height={LOCKUP_HEIGHT} src={art.lockup} width={LOCKUP_WIDTH} />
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
  const [lockupSrc, watermark, fonts] = await Promise.all([
    tinted(lockup.src, colors.ink),
    tinted(brandMark.src, colors.sky),
    Promise.all(
      BRAND_SHARE.fonts.map(async ({ src, weight }) => ({
        name: "Brand",
        weight,
        data: await publicFile(src),
      })),
    ),
  ]);
  return new ImageResponse(
    <Card card={card} colors={colors} art={{ lockup: lockupSrc, watermark }} />,
    {
      width: WIDTH,
      height: HEIGHT,
      fonts,
      headers: { "Cache-Control": available ? "public, max-age=3600" : "no-store" },
    },
  );
}
