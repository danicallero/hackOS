"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { BroadcastIcon } from "@phosphor-icons/react/dist/csr/Broadcast";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ImageIcon } from "@phosphor-icons/react/dist/csr/Image";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";
import { CreateCampaignPanel } from "./create-campaign-panel";
import { CreateItemPanel, type CreateKind } from "./create-item-panel";

/**
 * The only way to create anything in campaigns, the same in the section and in a campaign, which
 * is then already chosen.
 */
export function CreateMenu({
  campaign,
  variant = "default",
}: {
  campaign?: Campaign;
  variant?: "default" | "outline";
}) {
  const { t } = useLocale();
  const [kind, setKind] = useState<CreateKind>("email");
  const [open, setOpen] = useState<"item" | "campaign" | "template" | null>(null);
  const choose = (next: CreateKind) => () => {
    setKind(next);
    setOpen("item");
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant={variant}>
            <PlusIcon aria-hidden="true" />
            {t("create")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={choose("email")}>
            <EnvelopeSimpleIcon aria-hidden="true" />
            {t("campaignDeliveryEmail")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={choose("social")}>
            <ShareNetworkIcon aria-hidden="true" />
            {t("campaignDeliverySocial")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={choose("piece")}>
            <ImageIcon aria-hidden="true" />
            {t("campaignGraphicPiece")}
          </DropdownMenuItem>
          {!campaign && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setOpen("campaign")}>
                <BroadcastIcon aria-hidden="true" />
                {t("campaignLabel")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setOpen("template")}>
                <CopyIcon aria-hidden="true" />
                {t("campaignTemplate")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateItemPanel
        key={kind}
        kind={kind}
        campaign={campaign}
        open={open === "item"}
        onOpenChange={(next) => setOpen(next ? "item" : null)}
      />
      {!campaign && (
        <>
          <CreateCampaignPanel
            open={open === "campaign"}
            onOpenChange={(next) => setOpen(next ? "campaign" : null)}
          />
          <CreateCampaignPanel
            isTemplate
            open={open === "template"}
            onOpenChange={(next) => setOpen(next ? "template" : null)}
          />
        </>
      )}
    </>
  );
}
