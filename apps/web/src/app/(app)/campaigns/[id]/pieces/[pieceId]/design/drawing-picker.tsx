"use client";

import { BRAND_GROUPS, type BrandGroup, brandSlot } from "@hackos/shared/brand";
import { DESIGN_ART, flatArtName } from "@hackos/shared/campaign-design";
import { EMILIA_BOX, EMILIA_DRAWINGS } from "@hackos/shared/mascot-art";
import { memo, useRef, useState } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { HoverHint } from "@/components/ui/tooltip";
import { useServerResource } from "@/hooks/use-server-resource";
import { campaignBrandKey, campaignBrandUrl, piecesApi } from "@/lib/campaign-pieces";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { artName } from "./layer-copy";

export const useCampaignBrand = () =>
  useServerResource(campaignBrandKey, (signal) => piecesApi.brand(signal));

const FLAT = DESIGN_ART.filter((art) => flatArtName(art) !== null);
const GROUP_NAMES: Record<BrandGroup, MessageKey> = {
  logos: "brandLogos",
  characters: "brandCharacters",
  illustrations: "brandIllustrations",
  partners: "brandPartners",
};
const VIEW_BOX = `${EMILIA_BOX.x} ${EMILIA_BOX.y} ${EMILIA_BOX.width} ${EMILIA_BOX.height}`;

const FlatDrawing = memo(function FlatDrawing({ name }: { name: string }) {
  const markup = EMILIA_DRAWINGS[name as keyof typeof EMILIA_DRAWINGS];
  return (
    <svg
      aria-hidden="true"
      viewBox={VIEW_BOX}
      className="size-full fill-none stroke-current"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: constants from mascot-art.
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
});

/** Only what can be drawn: the flat Emilias, and the drawings the edition has (#2138). */
export function DrawingPicker({
  chosen,
  onChoose,
  goesOn = false,
  children,
}: {
  chosen?: string;
  onChoose: (art: string) => void;
  /** Choosing one takes the person somewhere else, and not back to the button. */
  goesOn?: boolean;
  /** The button that opens it. */
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const leaves = useRef(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        aria-label={t("campaignDesignDrawings")}
        align="start"
        onCloseAutoFocus={(event) => {
          if (leaves.current) event.preventDefault();
          leaves.current = false;
        }}
        className="max-h-(--radix-popover-content-available-height) w-96 overflow-y-auto overscroll-contain"
      >
        <Drawings
          chosen={chosen}
          onChoose={(art) => {
            leaves.current = goesOn;
            onChoose(art);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function Drawings({ chosen, onChoose }: { chosen?: string; onChoose: (art: string) => void }) {
  const { t } = useLocale();
  const brand = useCampaignBrand();
  const files = brand.data?.files.filter(({ slot }) => DESIGN_ART.includes(slot)) ?? [];
  const tile = (art: string, picture: React.ReactNode, ground?: string) => {
    const name = artName(art, t);
    return (
      <li key={art}>
        <HoverHint text={name}>
          <PlainButton
            aria-label={name}
            aria-pressed={art === chosen}
            onClick={() => onChoose(art)}
            className={cn(
              "button-interaction grid aspect-square w-full place-items-center rounded-control bg-muted p-2 text-foreground hover:bg-accent",
              art === chosen && "ring-2 ring-primary",
              ground,
            )}
          >
            {picture}
          </PlainButton>
        </HoverHint>
      </li>
    );
  };
  return (
    <div className="space-y-4">
      <DrawingGroup title={t("campaignDesignFlat")}>
        {FLAT.map((art) => tile(art, <FlatDrawing name={flatArtName(art) ?? ""} />))}
      </DrawingGroup>
      {brand.loading && <Spinner className="size-5" />}
      {!brand.data && brand.error !== null && (
        <LoadFailure
          title={t("couldNotLoadCampaignBrand")}
          error={brand.error}
          onRetry={brand.reload}
        />
      )}
      {BRAND_GROUPS.map((group) => {
        const own = files.filter(({ slot }) => brandSlot(slot)?.group === group);
        return (
          own.length > 0 && (
            <DrawingGroup key={group} title={t(GROUP_NAMES[group])}>
              {own.map((file) =>
                tile(
                  file.slot,
                  // biome-ignore lint/performance/noImgElement: private and served by the API, which next/image cannot read.
                  <img
                    src={campaignBrandUrl(file)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="size-full min-h-0 object-contain"
                  />,
                  // The art keeps its colors in both themes, so what is behind it does too.
                  /cream$/i.test(file.slot) ? "dark" : "light",
                ),
              )}
            </DrawingGroup>
          )
        );
      })}
    </div>
  );
}

function DrawingGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="type-subheading">{title}</h3>
      <ul className="grid grid-cols-5 gap-2">{children}</ul>
    </section>
  );
}
