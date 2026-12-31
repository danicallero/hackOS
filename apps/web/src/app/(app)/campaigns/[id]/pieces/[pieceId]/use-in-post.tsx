"use client";

import type {
  CampaignDeliveryDetail,
  CampaignPieceDetail,
  CampaignRender,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/hooks/use-mounted";
import { expireCampaignAssets } from "@/lib/campaign-assets";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { isRenderPending, piecesApi, renderReason } from "@/lib/campaign-pieces";
import { isUnpublished, postContentOf, postFileShape, postItems } from "@/lib/campaign-posts";
import { campaignRenderErrorText } from "@/lib/campaign-render-error";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** How often it looks at whether the file is ready. */
export const FILE_LOOK_MS = 1500;

/** An approved one is opened again on its own page, which says that it loses the approval. */
export const takesDesign = (post: CampaignDeliveryDetail) =>
  post.kind === "social" && post.status === "draft" && isUnpublished(post);

/**
 * From the design to the post in one press: saves it, makes the file the network needs, adds it to
 * the post and goes back there.
 */
export function UseInPost({
  piece,
  post,
  language,
  disabled,
  save,
  onRefused,
  focusProblem,
}: {
  piece: CampaignPieceDetail;
  post: CampaignDeliveryDetail;
  /** For a design that is not written in the language of the post. */
  language: Language;
  disabled: boolean;
  /** Null when it could not be saved, which the page explains. */
  save: () => Promise<CampaignPieceDetail | null>;
  onRefused: (error: unknown) => boolean;
  focusProblem: () => boolean;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const [pending, setPending] = useState(false);
  const { campaignId } = piece;

  async function finished(render: CampaignRender): Promise<CampaignRender | null> {
    let current = render;
    while (isRenderPending(current)) {
      await new Promise((resolve) => setTimeout(resolve, FILE_LOOK_MS));
      if (!mounted.current) return null;
      const { items } = await piecesApi.renders(campaignId, piece.id, 0);
      current = items.find(({ id }) => id === render.id) ?? current;
    }
    return current;
  }

  async function use() {
    const saved = await save();
    if (!saved) return;
    const { format, output } = postFileShape(post.post);
    const wanted = post.post?.language ?? language;
    const { items } = await piecesApi.render(campaignId, piece.id, saved.latestVersion, {
      languages: [saved.version.languages.includes(wanted) ? wanted : language],
      formats: [format],
      outputs: [output],
    });
    const render = await finished(items[0]);
    if (!render) return;
    const { assetId } = render;
    if (assetId === null) {
      toast.error(renderReason(render, t) ?? t("couldNotGenerateCampaignFiles"), {
        compactTitle: t("campaignDesignForPost"),
      });
      return;
    }
    // Read again: somebody can have changed the post while the design was being made.
    const now = await deliveriesApi.get(post);
    const files = postItems(postContentOf(now).files);
    const added = files.some((file) => file.assetId === assetId)
      ? now
      : await deliveriesApi.save(now, now.revision, { items: [...files, { assetId }] });
    storeDelivery(added);
    expireCampaignAssets(campaignId);
    if (mounted.current) router.push(`/campaigns/${campaignId}/deliveries/${post.id}`);
  }

  async function run() {
    if (pending) return;
    setPending(true);
    try {
      await use();
    } catch (error) {
      // The field can be in a language that is not on screen yet.
      flushSync(() => void onRefused(error));
      if (!focusProblem()) {
        toast.error(campaignRenderErrorText(error, t, t("couldNotGenerateCampaignFiles")), {
          compactTitle: t("campaignDesignForPost"),
        });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Button loading={pending} disabled={disabled} onClick={() => void run()}>
      {t(pending ? "campaignDesignPreparing" : "campaignDesignForPost")}
    </Button>
  );
}
