"use client";

import { CAMPAIGN_ALT_TEXT_MAX_LENGTH } from "@hackos/shared/campaign-networks";
import {
  CAMPAIGN_DELIVERY_MAX_ITEMS,
  type CampaignDeliveryProblem,
  type CampaignPost,
} from "@hackos/shared/campaigns";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useId, useState } from "react";
import { BuilderRowMenu } from "@/components/common/builder-row";
import { PageSection, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type PostFile, placementRule } from "@/lib/campaign-posts";
import { useLocale } from "@/lib/i18n";
import { AssetPreview, PreviewFailure, useAssetPreview } from "../../asset-preview";
import { TextLength } from "../../text-length";
import { FieldProblems } from "./field-problems";
import { PostFilePicker } from "./post-file-picker";
import type { PostDraft } from "./use-post-draft";

type Problems = readonly CampaignDeliveryProblem[];

/** What is wrong with the files as a group, said once above them. */
const ABOUT_ALL: readonly CampaignDeliveryProblem["reason"][] = [
  "file_missing",
  "too_many_files",
  "files_too_heavy",
  "video_not_alone",
  "video_needs_reel",
  "reel_needs_video",
];

export function PostFiles({
  campaignId,
  post,
  files,
  problems,
  draft,
  onDesign,
}: {
  campaignId: number;
  post: CampaignPost | null;
  files: readonly PostFile[];
  problems: Problems;
  /** Absent when the files can only be read. */
  draft?: PostDraft;
  /** Absent for whoever cannot turn a design into a file. */
  onDesign?: () => void;
}) {
  const { t } = useLocale();
  const pickerId = useId();
  const [choosing, setChoosing] = useState(false);
  if (!draft && files.length === 0) return null;
  const takesAltText = post ? placementRule(post)?.image?.hasAltText === true : false;
  const isFull = files.length >= CAMPAIGN_DELIVERY_MAX_ITEMS;
  return (
    <PageSection
      prominent
      title={t("campaignFiles")}
      action={
        draft && (
          <Button
            type="button"
            variant="outline"
            aria-expanded={choosing}
            aria-controls={choosing ? pickerId : undefined}
            onClick={() => setChoosing(!choosing)}
          >
            <PlusIcon aria-hidden="true" />
            {t("campaignPostAddFiles")}
          </Button>
        )
      }
    >
      <div className="space-y-3">
        <FieldProblems problems={problems.filter(({ reason }) => ABOUT_ALL.includes(reason))} />
        {choosing && draft && (
          <div id={pickerId}>
            <PostFilePicker
              campaignId={campaignId}
              chosen={files.map(({ asset }) => asset.id)}
              full={isFull}
              onAdd={draft.attach}
              onRemove={draft.detach}
              onDesign={onDesign}
              onClose={() => setChoosing(false)}
            />
          </div>
        )}
        {files.length > 0 && (
          <RowList>
            {files.map((file, index) => (
              <FileRow
                key={file.asset.id}
                file={file}
                problems={problems.filter(({ assetId }) => assetId === file.asset.id)}
                onDescribe={
                  draft && ((takesAltText && file.asset.kind === "image") || file.altText !== "")
                    ? (altText) => draft.describe(file.asset.id, altText)
                    : undefined
                }
                menu={
                  draft && (
                    <BuilderRowMenu
                      name={file.asset.fileName}
                      index={index}
                      count={files.length}
                      onMove={(by) => draft.move(index, by)}
                      onRemove={() => draft.detach(file.asset.id)}
                      removeLabel={t("remove")}
                    />
                  )
                }
              />
            ))}
          </RowList>
        )}
      </div>
    </PageSection>
  );
}

function FileRow({
  file: { asset, altText },
  problems,
  onDescribe,
  menu,
}: {
  file: PostFile;
  problems: Problems;
  onDescribe?: (altText: string) => void;
  menu: React.ReactNode;
}) {
  const { t } = useLocale();
  const id = useId();
  const preview = useAssetPreview(asset);
  const length = altText.trim().length;
  return (
    <div className="flex items-start gap-3 px-1 py-2.5">
      <span className="block size-20 shrink-0 overflow-hidden rounded-control border bg-muted p-1">
        {!preview.failure && <AssetPreview asset={asset} preview={preview} />}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="type-subheading wrap-anywhere">{asset.fileName}</p>
        <PreviewFailure asset={asset} preview={preview} />
        {onDescribe ? (
          <div className="grid gap-1">
            <Label htmlFor={id}>
              <span>
                {t("campaignPostAltText")} <span className="sr-only">{asset.fileName}</span>
              </span>
            </Label>
            <Input
              id={id}
              autoComplete="off"
              value={altText}
              aria-invalid={length > CAMPAIGN_ALT_TEXT_MAX_LENGTH || undefined}
              aria-describedby={`${id}-note`}
              // Enter in one line would save the whole post.
              onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
              onChange={(event) => onDescribe(event.target.value)}
            />
            <div id={`${id}-note`} className="type-meta">
              <TextLength length={length} max={CAMPAIGN_ALT_TEXT_MAX_LENGTH} />
            </div>
          </div>
        ) : (
          altText && <p className="text-sm wrap-anywhere">{altText}</p>
        )}
        <FieldProblems problems={problems} />
      </div>
      {menu}
    </div>
  );
}
