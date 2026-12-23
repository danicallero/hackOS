import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 4;

/**
 * #1420: a neutral composition that proves the pipeline end to end (safe zone, long text,
 * language, PNG and MP4). The branded announcement and sponsor templates replace it as
 * the lab's content; it stays as the render smoke test. Motion is CSS keyframes, so no
 * GSAP is fetched from a CDN; `data-no-timeline` tells HyperFrames not to wait for one.
 */
export const sampleTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.sample,
  durationSeconds: DURATION,
  stillAtSeconds: 2,
  sampleFields: {
    title: "Inscripciones abiertas",
    subtitle: "Del 12 al 14 de marzo",
  },
  compose: composeSample,
};

function composeSample({ format, locale, fields }: TemplateInput): string {
  const { width, height, safe } = format;
  const titleSize = Math.round(Math.min(width, height) * 0.085);
  const subtitle = fields.subtitle ? `<p id="subtitle">${escapeHtml(fields.subtitle)}</p>` : "";
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: #111418; }
      #root { width: 100%; height: 100%; }
      /* HyperFrames positions every clip absolutely, so one clip spans the safe zone and the
         text flows inside it. */
      #stack {
        position: absolute;
        inset: ${safe.top}px ${safe.right}px ${safe.bottom}px ${safe.left}px;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        gap: ${Math.round(titleSize * 0.4)}px;
        color: #f4f5f7;
        font-family: "DejaVu Sans", "Liberation Sans", Arial, sans-serif;
      }
      #rule {
        width: ${Math.round(titleSize * 1.6)}px;
        height: ${Math.max(6, Math.round(titleSize * 0.12))}px;
        background: #f4f5f7;
        transform-origin: left center;
        animation: grow 700ms cubic-bezier(0.2, 0, 0, 1) both;
      }
      #title {
        font-size: ${titleSize}px;
        line-height: 1.08;
        font-weight: 700;
        overflow-wrap: anywhere;
        animation: rise 800ms cubic-bezier(0.2, 0, 0, 1) 150ms both;
      }
      #subtitle {
        font-size: ${Math.round(titleSize * 0.42)}px;
        line-height: 1.3;
        opacity: 0.8;
        overflow-wrap: anywhere;
        animation: rise 800ms cubic-bezier(0.2, 0, 0, 1) 350ms both;
      }
      @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
      @keyframes rise {
        from { opacity: 0; transform: translateY(${Math.round(titleSize * 0.5)}px); }
        to { opacity: 1; transform: translateY(0); }
      }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${DURATION}" data-width="${width}" data-height="${height}">
      <div id="stack" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="0">
        <div id="rule"></div>
        <h1 id="title">${escapeHtml(fields.title ?? "")}</h1>
        ${subtitle}
      </div>
    </div>
  </body>
</html>
`;
}
