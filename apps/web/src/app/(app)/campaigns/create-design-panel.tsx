"use client";

import { CAMPAIGN_DESIGN_TEMPLATE, starterDesign } from "@hackos/shared/campaign-design";
import type { CampaignFormatId, CampaignPiecePreview } from "@hackos/shared/campaign-render";
import type { CampaignTemplateStart } from "@hackos/shared/campaign-template-start";
import {
  CAMPAIGN_TEMPLATES,
  type CampaignTemplateId,
  campaignCompanyImages,
  campaignTemplate,
} from "@hackos/shared/campaign-templates";
import type { CampaignBrandResources, CampaignTemplatePiece } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useRouter } from "next/navigation";
import { Fragment, useId, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useMounted } from "@/hooks/use-mounted";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import {
  campaignBrandKey,
  pieceKey,
  piecesApi,
  storePiece,
  templatePiecesKey,
  templateStartKey,
} from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { peekServerState } from "@/lib/server-state";
import { drawable, MAX_HEIGHT, PreviewError, Stage } from "./[id]/pieces/[pieceId]/piece-preview";

/** The brand sheet and the sample are for whoever makes templates, not for a campaign. */
type ReadyMadeId = Exclude<
  CampaignTemplateId,
  typeof CAMPAIGN_DESIGN_TEMPLATE | "brand-sheet" | "sample"
>;
/** When each one is usually posted, in that order: nobody looks for a winner before the event. */
const MOMENTS = {
  campaignDesignBefore: [
    "announcement",
    "sponsor",
    "call",
    "statistics",
    "places-left",
    "countdown",
    "information",
    "greeting",
  ],
  campaignDesignDuring: ["schedule", "activity", "notice", "meal"],
  campaignDesignAfter: ["winners", "photo", "sponsors", "mosaic"],
} as const satisfies Record<string, readonly ReadyMadeId[]>;
const READY_MADE = Object.values(MOMENTS)
  .flat()
  .map((id) => CAMPAIGN_TEMPLATES[id]);

interface DesignedPost {
  id: number;
  name: string;
  language: Language;
  plannedOn: string | null;
  format: CampaignFormatId;
}

const blankDesign = ({ files }: CampaignBrandResources) =>
  starterDesign(files.map(({ slot }) => slot));

/** #1420: a design for a post, which gives it its name, its language, its format and its day. */
export function CreateDesignPanel({
  campaignId,
  post,
  open,
  onOpenChange,
}: {
  campaignId: number;
  post: DesignedPost;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const id = useId();
  const [start, setStart] = useState<string>(CAMPAIGN_DESIGN_TEMPLATE);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  const kept = useServerResource(templatePiecesKey, (signal) => piecesApi.inTemplates(signal), {
    enabled: open,
  });
  const starts = kept.data?.items ?? [];
  const original = starts.find((piece) => String(piece.id) === start) ?? null;
  const { name, language, plannedOn, format } = post;

  function choose(next: string) {
    setStart(next);
    setSubjectId(null);
    setFailure(null);
  }

  async function newPiece(): Promise<Parameters<typeof piecesApi.create>[1]> {
    if (original) {
      return { name, copyFrom: { campaignId: original.campaign.id, pieceId: original.id } };
    }
    const template = READY_MADE.find((ready) => ready.id === start);
    const { version } = template ?? CAMPAIGN_TEMPLATES.design;
    if (!template) {
      return {
        name,
        template: { id: CAMPAIGN_DESIGN_TEMPLATE, version },
        content: { [language]: { fields: { text1: name }, images: {} } },
        design: blankDesign(await piecesApi.brand()),
      };
    }
    const known =
      peekServerState<CampaignTemplateStart>(templateStartKey(start, language, plannedOn)) ??
      (await piecesApi.templateStart(start, language, plannedOn));
    return {
      name,
      template: { id: start, version },
      content: { [language]: { fields: startFields(known, subjectId), images: {} } },
    };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (creating.current) return;
    creating.current = true;
    setPending(true);
    setFailure(null);
    try {
      const piece = await piecesApi.create(campaignId, await newPiece());
      storePiece(piece);
      onOpenChange(false);
      if (mounted.current)
        router.push(`/campaigns/${campaignId}/pieces/${piece.id}?post=${post.id}`);
    } catch (error) {
      setFailure(error);
    } finally {
      creating.current = false;
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      pending={pending}
      size="xl"
      title={t("createCampaignPiece")}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <SubmitButton form={id} pending={pending}>
            {t("create")}
          </SubmitButton>
        </>
      }
    >
      <form id={id} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotCreateCampaignPiece"))} />
        )}
        {kept.error !== null && (
          <ContextualError
            message={apiErrorText(kept.error, t, t("couldNotLoadCampaignTemplates"))}
            error={kept.error}
            onRetry={kept.reload}
          />
        )}
        <div className="grid items-start gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
          <StartPicker value={start} kept={starts} disabled={pending} onChange={choose} />
          <div className="min-w-0 space-y-3 md:sticky md:top-0">
            {original ? (
              <KeptPreview key={start} piece={original} language={language} format={format} />
            ) : start === CAMPAIGN_DESIGN_TEMPLATE ? (
              <BlankPreview post={post} />
            ) : (
              <ReadyMadePreview
                key={start}
                templateId={start}
                post={post}
                subjectId={subjectId}
                disabled={pending}
                onSubject={setSubjectId}
              />
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}

const startFields = ({ fields, subjects }: CampaignTemplateStart, subjectId: string | null) => ({
  ...fields,
  ...(subjects.find(({ id }) => id === subjectId) ?? subjects[0])?.fields,
});

/** A list beside the preview, and where one is over the other, a control that leaves it in sight. */
function StartPicker({
  value,
  kept,
  disabled,
  onChange,
}: {
  value: string;
  kept: readonly CampaignTemplatePiece[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const isBeside = useMediaQuery("(min-width: 768px)");
  const groups = [
    {
      title: t("campaignStartTemplates"),
      items: kept.map((piece) => ({ value: String(piece.id), label: piece.name })),
    },
    ...(["campaignDesignBefore", "campaignDesignDuring", "campaignDesignAfter"] as const).map(
      (moment) => ({
        title: t(moment),
        items: MOMENTS[moment].map((value: string) => ({ value, label: templateName(value, t) })),
      }),
    ),
  ].filter(({ items }) => items.length > 0);
  if (!isBeside) {
    return (
      <div className="grid gap-2">
        <Label htmlFor={id}>{t("campaignStartFrom")}</Label>
        <Select value={value} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={CAMPAIGN_DESIGN_TEMPLATE}>{t("campaignStartBlank")}</SelectItem>
            {groups.map(({ title, items }) => (
              <SelectGroup key={title}>
                <SelectLabel>{title}</SelectLabel>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  return (
    <RadioGroup<string>
      label={t("campaignStartFrom")}
      value={value}
      disabled={disabled}
      onValueChange={onChange}
    >
      <RadioOption value={CAMPAIGN_DESIGN_TEMPLATE} label={t("campaignStartBlank")} />
      {groups.map(({ title, items }) => (
        <Fragment key={title}>
          <p className="pt-3 type-meta">{title}</p>
          {items.map((item) => (
            <RadioOption key={item.value} value={item.value} label={item.label} />
          ))}
        </Fragment>
      ))}
    </RadioGroup>
  );
}

function ReadyMadePreview({
  templateId,
  post: { language, plannedOn, format },
  subjectId,
  disabled,
  onSubject,
}: {
  templateId: string;
  post: DesignedPost;
  subjectId: string | null;
  disabled: boolean;
  onSubject: (id: string) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const start = useServerResource(templateStartKey(templateId, language, plannedOn), (signal) =>
    piecesApi.templateStart(templateId, language, plannedOn, signal),
  );
  const fields = start.data && startFields(start.data, subjectId);
  const subjects = start.data?.subjects ?? [];
  const template = campaignTemplate(templateId);
  const isMissing = Boolean(
    template &&
      fields &&
      drawable(template, { fields, images: {} }, campaignCompanyImages(template)).isMissing,
  );
  return (
    <>
      {subjects.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor={id}>{t("campaignDesignAbout")}</Label>
          <Select
            value={subjectId ?? subjects[0]?.id}
            onValueChange={onSubject}
            disabled={disabled}
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {subjects.map((subject) => (
                <SelectItem key={subject.id} value={subject.id}>
                  {subject.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <Drawn
        language={language}
        format={format}
        from={fields && { templateId, fields }}
        error={start.error}
        onRetry={start.reload}
        draw={(signal) =>
          piecesApi.previewTemplate(templateId, { language, format, fields: fields ?? {} }, signal)
        }
        note={isMissing && t("campaignPiecePreviewExample")}
      />
    </>
  );
}

function BlankPreview({ post: { name, language, format } }: { post: DesignedPost }) {
  const brand = useServerResource(campaignBrandKey, (signal) => piecesApi.brand(signal));
  const design = brand.data && blankDesign(brand.data);
  const fields = { text1: name };
  return (
    <Drawn
      language={language}
      format={format}
      from={design && { design, fields }}
      error={brand.error}
      onRetry={brand.reload}
      draw={(signal) =>
        piecesApi.previewTemplate(
          CAMPAIGN_DESIGN_TEMPLATE,
          { language, format, fields, ...(design && { design }) },
          signal,
        )
      }
    />
  );
}

function KeptPreview({
  piece: { id, campaign },
  language: wanted,
  format,
}: {
  piece: CampaignTemplatePiece;
  language: Language;
  format: CampaignFormatId;
}) {
  const source = { campaignId: campaign.id, id };
  const piece = useServerResource(pieceKey(campaign.id, id), (signal) =>
    piecesApi.get(campaign.id, id, signal),
  );
  const { content, design, number } = piece.data?.version ?? {};
  const language = content?.[wanted] ? wanted : (LANGS.find((lang) => content?.[lang]) ?? wanted);
  const variant = content?.[language];
  return (
    <Drawn
      language={language}
      format={format}
      from={variant && { ...source, number }}
      error={piece.error}
      onRetry={piece.reload}
      draw={(signal) =>
        piecesApi.preview(
          source,
          {
            ...{ language, format, variant: variant ?? { fields: {}, images: {} } },
            ...(design && { design }),
          },
          signal,
        )
      }
    />
  );
}

/** The drawing is kept by what it is made from, so looking at one again does not ask for it. */
function Drawn({
  language,
  format,
  from,
  error: sourceError,
  onRetry,
  draw,
  note = false,
}: {
  language: Language;
  format: CampaignFormatId;
  /** Nothing while it is being read. */
  from: object | null | undefined;
  error: unknown;
  onRetry: () => unknown;
  draw: (signal: AbortSignal) => Promise<CampaignPiecePreview>;
  /** About the drawing, so only under one. */
  note?: string | false;
}) {
  const { t } = useLocale();
  const key = JSON.stringify({ from, language, format });
  const drawing = useServerResource(["campaigns", "drawing", key], draw, {
    enabled: Boolean(from),
  });
  const error = sourceError ?? drawing.error;
  if (error !== null) {
    return (
      <PreviewError
        error={error}
        onRetry={() => void (sourceError === null ? drawing.reload() : onRetry())}
      />
    );
  }
  if (!drawing.data) {
    return <Skeleton className="w-full rounded-surface" style={{ height: MAX_HEIGHT }} />;
  }
  return (
    <>
      <Stage
        key={key}
        piece={{ ...drawing.data, key, language, format }}
        title={t("campaignPiecePreviewOf", { language: languageName(language) })}
      />
      <p role="status" className="type-meta empty:hidden">
        {note}
      </p>
    </>
  );
}
