"use client";

import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  CAMPAIGN_RENDER_OUTPUTS,
} from "@hackos/shared/campaign-render";
import type { CampaignPieceDetail } from "@hackos/shared/campaigns";
import { ImagesIcon } from "@phosphor-icons/react/dist/csr/Images";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { apiErrorText } from "@/lib/api-error-text";
import { piecesApi, type RenderChoice } from "@/lib/campaign-pieces";
import { formatName, outputName } from "@/lib/campaign-template-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";

/** Which files to make of the saved version. Closing it keeps what was chosen. */
export function RenderPanel({
  piece,
  open,
  onOpenChange,
  onCloseAutoFocus,
  onRequested,
  onRefused,
}: {
  piece: CampaignPieceDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onRequested: () => void;
  /** True when the page shows the reason itself, so the panel has nothing to add. */
  onRefused: (error: unknown) => boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  // What is left out is kept, so a language saved later comes chosen like the rest.
  const [skipped, setSkipped] = useState<RenderChoice["languages"]>([]);
  const [formats, setFormats] = useState<RenderChoice["formats"]>([]);
  const [outputs, setOutputs] = useState<RenderChoice["outputs"]>(["png"]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const available = LANGS.filter((language) => piece.version.languages.includes(language));
  const languages = available.filter((language) => !skipped.includes(language));
  const count = languages.length * formats.length * outputs.length;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || count === 0) return;
    setPending(true);
    setFailure(null);
    try {
      await piecesApi.render(piece.campaignId, piece.id, piece.latestVersion, {
        languages,
        formats,
        outputs,
      });
      onRequested();
      onOpenChange(false);
    } catch (err) {
      if (onRefused(err)) onOpenChange(false);
      else setFailure(err);
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
      onCloseAutoFocus={onCloseAutoFocus}
      icon={ImagesIcon}
      title={t("campaignGenerateFiles")}
      footer={
        <>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <SubmitButton form={id} pending={pending} disabled={count === 0}>
            {count === 0 ? t("campaignGenerateFiles") : t("campaignGenerateCount", { count })}
          </SubmitButton>
        </>
      }
    >
      <form
        id={id}
        onSubmit={(event) => void submit(event)}
        className="space-y-(--page-section-gap)"
      >
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotGenerateCampaignFiles"))} />
        )}
        <Choices
          legend={t("campaignPieceLanguages")}
          options={available}
          chosen={languages}
          disabled={pending}
          label={languageName}
          onChange={(next) => setSkipped(available.filter((language) => !next.includes(language)))}
        />
        <Choices
          legend={t("campaignFormats")}
          options={CAMPAIGN_FORMAT_IDS}
          chosen={formats}
          disabled={pending}
          label={(format) => formatName(format, t)}
          detail={(format) =>
            `${CAMPAIGN_FORMATS[format].width} × ${CAMPAIGN_FORMATS[format].height}`
          }
          onChange={setFormats}
        />
        <Choices
          legend={t("campaignOutputs")}
          options={CAMPAIGN_RENDER_OUTPUTS}
          chosen={outputs}
          disabled={pending}
          label={(output) => outputName(output, t)}
          onChange={setOutputs}
        />
      </form>
    </SidePanelEditor>
  );
}

function Choices<Option extends string>({
  legend,
  options,
  chosen,
  disabled,
  label,
  detail,
  onChange,
}: {
  legend: string;
  options: readonly Option[];
  chosen: readonly Option[];
  disabled: boolean;
  label: (option: Option) => string;
  detail?: (option: Option) => string;
  onChange: (chosen: Option[]) => void;
}) {
  const id = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="type-label mb-1">{legend}</legend>
      {options.map((option) => (
        <label
          key={option}
          htmlFor={`${id}-${option}`}
          className="flex min-h-control items-center gap-2 rounded-control px-2 text-sm hover:bg-muted/50"
        >
          <Checkbox
            id={`${id}-${option}`}
            checked={chosen.includes(option)}
            onCheckedChange={(checked) =>
              // In the order they are declared, whatever the order they were chosen in.
              onChange(
                options.filter((other) =>
                  other === option ? checked === true : chosen.includes(other),
                ),
              )
            }
          />
          <span className="min-w-0 flex-1">{label(option)}</span>
          {detail && (
            <span className="text-xs text-muted-foreground tabular-nums">{detail(option)}</span>
          )}
        </label>
      ))}
    </fieldset>
  );
}
