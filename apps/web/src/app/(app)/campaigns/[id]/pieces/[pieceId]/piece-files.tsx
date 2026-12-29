"use client";

import type { CampaignPieceDetail, CampaignRender } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection, RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useLiveQuery } from "@/hooks/use-live-query";
import { apiErrorReason } from "@/lib/api-error-reason";
import { pieceRendersKey, piecesApi, RENDER_PAGE_SIZE, renderReason } from "@/lib/campaign-pieces";
import { campaignRenderErrorText } from "@/lib/campaign-render-error";
import { formatName, outputName } from "@/lib/campaign-template-copy";
import { languageName, type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { CampaignNotice } from "../../campaign-notice";
import { RenderPanel } from "./render-panel";
import { RenderPreview } from "./render-preview";

const isPending = ({ status }: CampaignRender) => status === "queued" || status === "running";

const renderTitle = ({ format, language }: CampaignRender, t: Translate) =>
  `${formatName(format, t)}, ${languageName(language)}`;

const renderFacts = ({ output, version }: CampaignRender, t: Translate) =>
  [outputName(output, t), t("campaignPieceVersion", { number: version })] as const;

export function PieceFiles({
  piece,
  canRender,
  blocked,
  onRefused,
  onRequested,
  focusProblem,
}: {
  piece: CampaignPieceDetail;
  canRender: boolean;
  /** Why new files cannot be asked for right now, already localized. */
  blocked: string | null;
  onRefused: (error: unknown) => boolean;
  onRequested: () => void;
  /** Takes the person to the field of the last refusal; false when there is none. */
  focusProblem: () => boolean;
}) {
  const { t } = useLocale();
  const { campaignId, id: pieceId } = piece;
  const [offset, setOffset] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  /** The newest file there was when the server said it cannot make them: a newer one proves it can. */
  const [notConfiguredSince, setNotConfiguredSince] = useState<number | null>(null);
  const failureToast = useRef<string>(undefined);
  const [busy, setBusy] = useState<number | null>(null);
  const [previewed, setPreviewed] = useState<CampaignRender | null>(null);
  const live = useLiveQuery(
    (signal) => piecesApi.renders(campaignId, pieceId, offset, signal),
    REALTIME_SCOPES.CAMPAIGNS,
    [EVENTS.CAMPAIGN_RENDER_CHANGED],
    { resourceKey: pieceRendersKey(pieceId, offset) },
  );
  const renders = live.data?.items ?? [];
  const pending = renders.filter(isPending).length;
  const newest = Math.max(0, ...renders.map(({ id }) => id));
  const notConfigured = notConfiguredSince !== null && newest <= notConfiguredSince;

  function refused(error: unknown): boolean {
    if (apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_RENDER_NOT_CONFIGURED) {
      setNotConfiguredSince(newest);
      return true;
    }
    return onRefused(error);
  }

  function requested() {
    onRequested();
    setOffset(0);
    void live.refetch();
  }

  async function run(render: CampaignRender, failure: string, task: () => Promise<unknown>) {
    setBusy(render.id);
    if (failureToast.current) toast.dismiss(failureToast.current);
    try {
      await task();
    } catch (err) {
      // The field can be in a language that is not on screen yet.
      flushSync(() => void refused(err));
      if (!focusProblem()) {
        failureToast.current = toast.error(campaignRenderErrorText(err, t, failure), {
          compactTitle: renderTitle(render, t),
        });
      }
    } finally {
      setBusy(null);
    }
  }

  const download = (render: CampaignRender, assetId: number) =>
    run(render, t("couldNotLoadCampaignFile"), () =>
      piecesApi.downloadFile(campaignId, assetId, `${piece.name}.${render.output}`),
    );
  const cancel = (render: CampaignRender) =>
    run(render, t("couldNotCancelCampaignFile"), () =>
      // It can finish meanwhile: either way the list then tells how it ended.
      piecesApi.cancelRender(campaignId, render.id).finally(() => live.refetch()),
    );
  const repeat = (render: CampaignRender) =>
    run(render, t("couldNotGenerateCampaignFiles"), async () => {
      const { language, format, output, version } = render;
      await piecesApi.render(campaignId, pieceId, version, {
        languages: [language],
        formats: [format],
        outputs: [output],
      });
      requested();
    });

  function rowActions(render: CampaignRender): RowAction[] {
    const shared = { loading: busy === render.id, disabled: busy !== null };
    const { assetId } = render;
    if (assetId !== null) {
      return [
        {
          ...shared,
          id: "download",
          label: t("campaignDownloadFile"),
          icon: <DownloadSimpleIcon aria-hidden="true" />,
          onSelect: () => void download(render, assetId),
        },
        {
          id: "preview",
          label: t("preview"),
          icon: <EyeIcon aria-hidden="true" />,
          onSelect: () => setPreviewed(render),
        },
      ];
    }
    if (!canRender) return [];
    if (isPending(render)) {
      return [
        {
          ...shared,
          id: "cancel",
          label: t("campaignCancelFile"),
          icon: <XIcon aria-hidden="true" />,
          onSelect: () => void cancel(render),
        },
      ];
    }
    if (render.version !== piece.latestVersion || notConfigured) return [];
    return [
      {
        ...shared,
        id: "repeat",
        label: t("campaignGenerateAgain"),
        icon: <ArrowsClockwiseIcon aria-hidden="true" />,
        onSelect: () => void repeat(render),
      },
    ];
  }

  return (
    <PageSection
      prominent
      title={t("campaignFiles")}
      action={
        canRender &&
        !notConfigured && (
          <Button
            type="button"
            variant="outline"
            disabled={blocked !== null}
            onClick={() => setPanelOpen(true)}
          >
            {t("campaignGenerateFiles")}
          </Button>
        )
      }
    >
      {notConfigured && (
        <CampaignNotice title={t("campaignRenderNotConfigured")}>
          {t("campaignRenderNotConfiguredHint")}
        </CampaignNotice>
      )}
      {canRender && !notConfigured && blocked && (
        <p className="py-1 text-sm text-muted-foreground">{blocked}</p>
      )}
      <p role="status" className="sr-only">
        {pending > 0 && t("campaignFilesPending", { count: pending })}
      </p>
      <SectionRecords
        query={{ data: live.data?.items ?? null, error: live.error, refetch: live.refetch }}
        failure={t("couldNotLoadCampaignFiles")}
        empty={<EmptyState art="folder" title={t("noCampaignFiles")} />}
      >
        {(items) => (
          <RowList>
            {items.map((render) => (
              <FileRow key={render.id} render={render} actions={rowActions(render)} />
            ))}
          </RowList>
        )}
      </SectionRecords>
      <RangePager
        offset={offset}
        pageSize={RENDER_PAGE_SIZE}
        total={live.data?.total ?? 0}
        onOffsetChange={setOffset}
      />
      {live.data && live.stale && (
        <StaleDataNotice error={live.staleError} onRetry={() => live.refetch()} />
      )}
      {canRender && (
        <RenderPanel
          piece={piece}
          open={panelOpen}
          onOpenChange={setPanelOpen}
          onCloseAutoFocus={(event) => {
            if (focusProblem()) event.preventDefault();
          }}
          onRequested={requested}
          onRefused={refused}
        />
      )}
      {previewed?.assetId && (
        <RenderPreview
          render={previewed}
          assetId={previewed.assetId}
          title={renderTitle(previewed, t)}
          downloading={busy === previewed.id}
          onDownload={() => void download(previewed, previewed.assetId as number)}
          onClose={() => setPreviewed(null)}
        />
      )}
    </PageSection>
  );
}

function FileRow({ render, actions }: { render: CampaignRender; actions: RowAction[] }) {
  const { t } = useLocale();
  const [output, version] = renderFacts(render, t);
  const name = [renderTitle(render, t), output, version].join(", ");
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-48">
        <p className="type-row-title wrap-anywhere">{renderTitle(render, t)}</p>
        <p className="flex flex-wrap gap-x-3 type-meta">
          <span>{output}</span>
          <span>{version}</span>
        </p>
      </div>
      <div className="min-w-0 flex-1 basis-40">
        <RenderState render={render} />
      </div>
      <div className="w-16 shrink-0">
        <RowActions
          actions={actions.map((action) => ({ ...action, label: `${action.label}: ${name}` }))}
        />
      </div>
    </div>
  );
}

const FINAL = {
  succeeded: { tone: "success", label: "campaignFileReady" },
  failed: { tone: "danger", label: "campaignFileFailed" },
  canceled: { tone: "neutral", label: "campaignFileCanceled" },
} as const;

function RenderState({ render }: { render: CampaignRender }) {
  const { t } = useLocale();
  const { status, progress } = render;
  if (status === "running") {
    return (
      <div className="flex w-full max-w-60 items-center gap-3">
        <Progress value={progress} aria-label={renderTitle(render, t)} />
        <span className="w-9 shrink-0 text-right text-sm tabular-nums">{progress}%</span>
      </div>
    );
  }
  const reason = renderReason(render, t);
  const isDeleted = status === "succeeded" && render.assetId === null;
  const state =
    status === "queued" || isDeleted
      ? {
          tone: "neutral" as const,
          label: isDeleted ? ("campaignFileDeleted" as const) : ("campaignFileQueued" as const),
        }
      : FINAL[status];
  return (
    <div className="min-w-0">
      <StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge>
      {reason && <p className="whitespace-normal type-meta">{reason}</p>}
    </div>
  );
}
