"use client";

import { campaignPieceTemplate } from "@hackos/shared/campaign-templates";
import {
  CAMPAIGN_NAME_MAX_LENGTH,
  type Campaign,
  type CampaignDeliveryDetail,
  type CampaignPieceDetail,
  type CampaignRenderProblem,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useRef, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { MoreMenu } from "@/components/common/more-menu";
import { PageHeader } from "@/components/common/page-header";
import { Property, PropertyList, TextProperty } from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  confirmDiscardUnsavedChanges,
  useLeaveDeleted,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import type { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import {
  authorName,
  type PieceWork,
  piecesApi,
  renderProblems,
  storePiece,
} from "@/lib/campaign-pieces";
import { postFileShape } from "@/lib/campaign-posts";
import { templateName } from "@/lib/campaign-template-copy";
import { campaignName } from "@/lib/campaigns";
import { formatEventDate } from "@/lib/datetime";
import { LANGS, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { DeleteModal, pieceDeletion } from "../../../delete-modal";
import { useCampaignStatus, usePieceStatus } from "../../../use-campaign-status";
import { CampaignNotice } from "../../campaign-notice";
import { DesignForm } from "./design/design-form";
import { LayerList } from "./design/layer-list";
import { DesignProperties } from "./design/layer-properties";
import { useDesignEditor } from "./design/use-design-editor";
import { PieceFiles } from "./piece-files";
import { PieceForm } from "./piece-form";
import { PieceHistory } from "./piece-history";
import { PiecePreview } from "./piece-preview";
import { takesDesign, UseInPost } from "./use-in-post";
import { pieceInputId, usePieceDraft } from "./use-piece-draft";

/** What the page answers by reading the records again: a notice then says how to go on. */
const CHANGED_ELSEWHERE: readonly (string | null)[] = [
  ERROR_REASONS.CAMPAIGN_ARCHIVED,
  ERROR_REASONS.CAMPAIGN_PIECE_ARCHIVED,
  ERROR_REASONS.CAMPAIGN_PIECE_CHANGED,
  ERROR_REASONS.CAMPAIGN_TEMPLATE_CHANGED,
];

const problemId = ({ language, part, name }: CampaignRenderProblem) =>
  part === "language" || name === null ? null : pieceInputId({ language, part, name });

export function PieceEditor({
  campaign,
  piece,
  post,
  onStale,
}: {
  campaign: Campaign;
  piece: CampaignPieceDetail;
  /** The one that asked for this design. */
  post?: CampaignDeliveryDetail;
  /** Reads the campaign and the piece again. */
  onStale: () => void;
}) {
  const { t, language: uiLanguage } = useLocale();
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const mayRender = useCan(CAPABILITIES.CAMPAIGNS_RENDER);
  const campaignArchived = campaign.status === "archived";
  const archived = campaignArchived || piece.status === "archived";
  const readOnly = !canWrite || archived;
  const latest = piece.version;
  const draft = usePieceDraft(latest);
  const firstFormat = post && postFileShape(post.post).format;
  const editor = useDesignEditor(draft, firstFormat);
  /** Where the canvas has its panel beside it. */
  const isWide = useMediaQuery("(min-width: 1024px)");
  useUnsavedChangesGuard(draft.dirty, { guardBrowserBack: true });
  const [language, setLanguage] = useState<Language>(
    () =>
      [post?.post?.language, uiLanguage, ...LANGS].find((lang) => lang && latest.content[lang]) ??
      uiLanguage,
  );
  const [shownVersion, setShownVersion] = useState<number | null>();
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  // Two presses of the shortcut can both arrive before the button renders as disabled.
  const saving = useRef(false);
  const problemToFocus = useRef<string | null>(null);
  const campaignStatus = useCampaignStatus();
  const pieceStatus = usePieceStatus();
  const leaveDeleted = useLeaveDeleted();
  const [deleting, setDeleting] = useState(false);
  const restoring = campaignStatus.pendingId !== null || pieceStatus.pendingId !== null;

  // The API can know a newer template than this page, and the page than the saved version.
  const [reportedTemplate, setReportedTemplate] = useState<number | null>(null);
  const template = campaignPieceTemplate(piece.templateId, draft.design, { isDraft: true });
  const templateVersion =
    reportedTemplate ?? Math.max(template?.version ?? 0, latest.template.version);
  const isOldVersion = latest.template.version < templateVersion;
  const isOldPage = template !== null && template.version < templateVersion;

  /** Whether the page itself now tells what happened and what can be done. */
  function answered(error: unknown): boolean {
    const reason = apiErrorReason(error);
    if (reason === ERROR_REASONS.CAMPAIGN_TEMPLATE_CHANGED) {
      const { currentVersion } = (error as ApiError).details as { currentVersion?: number };
      setReportedTemplate(currentVersion ?? null);
    }
    const problems = renderProblems(error);
    if (problems.length > 0) {
      draft.setProblems(problems);
      setLanguage(problems[0].language);
      // The field of a layer is only on the page while the layer is selected.
      editor?.select(problems[0].name);
      problemToFocus.current = problemId(problems[0]);
      return true;
    }
    if (!CHANGED_ELSEWHERE.includes(reason)) return false;
    onStale();
    return false;
  }

  /** False when no field on the page has the problem. */
  function focusProblem(): boolean {
    const field = problemToFocus.current && document.getElementById(problemToFocus.current);
    problemToFocus.current = null;
    if (!field) return false;
    field.focus();
    return true;
  }

  /** What was saved, or null when it was refused, which the page then explains. */
  async function save(basedOn = draft.base.number): Promise<CampaignPieceDetail | null> {
    if (saving.current) return null;
    saving.current = true;
    setPending(true);
    setFailure(null);
    try {
      const saved = await piecesApi.save(piece.campaignId, piece.id, {
        basedOn,
        templateVersion,
        content: draft.content,
        ...(draft.design && { design: draft.design }),
      });
      draft.saved(saved);
      storePiece(saved);
      toast.success(t("campaignPieceSaved", { number: saved.latestVersion }), {
        compactTitle: t("saveChanges"),
      });
      return saved;
    } catch (err) {
      answered(err);
      setFailure(err);
      return null;
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  async function startFrom(work: PieceWork) {
    if (!(await confirmDiscardUnsavedChanges(draft.dirty))) return;
    draft.startFrom(work);
    editor?.select(null);
    setFailure(null);
    setShownVersion(undefined);
  }

  async function rename(name: string | null) {
    try {
      storePiece(await piecesApi.rename(piece.campaignId, piece.id, campaignName(name ?? "")));
    } catch (err) {
      answered(err);
      throw err;
    }
  }

  const shownVariant = draft.content[language];
  const savedAt = formatEventDate(latest.createdAt, uiLanguage, "dateTime");
  const savedBy = authorName(latest.author, t);
  const blockedReason = draft.dirty
    ? t("campaignFilesSaveFirst")
    : isOldVersion
      ? t("campaignFilesTemplateFirst")
      : null;

  const back = post
    ? `/campaigns/${campaign.id}/deliveries/${post.id}`
    : `/campaigns?view=${campaign.isTemplate ? "templates" : "designs"}`;

  return (
    <RecordLayout
      wide={editor !== null}
      header={
        <PageHeader
          context={
            <BackLink
              href={back}
              label={post?.name ?? t(campaign.isTemplate ? "campaignTemplates" : "campaigns")}
            />
          }
          primaryAction={
            post &&
            takesDesign(post) &&
            canWrite &&
            mayRender &&
            !archived &&
            template !== null && (
              <UseInPost
                piece={piece}
                post={post}
                language={language}
                disabled={pending || draft.conflict}
                save={async () => (draft.dirty || isOldVersion ? save() : piece)}
                onRefused={answered}
                focusProblem={focusProblem}
              />
            )
          }
          title={piece.name}
          state={
            piece.status === "archived" && (
              <StatusBadge tone="neutral">{t("campaignPieceArchived")}</StatusBadge>
            )
          }
          secondaryActions={
            <>
              <Button variant="outline" onClick={() => setShownVersion(null)}>
                <ClockCounterClockwiseIcon aria-hidden="true" />
                {t("versionHistory")}
              </Button>
              {canWrite && !campaignArchived && (
                <MoreMenu loading={pieceStatus.pendingId !== null}>
                  {!archived && (
                    <DropdownMenuItem onSelect={() => void pieceStatus.toggle(piece)}>
                      <ArchiveIcon aria-hidden="true" />
                      {t("archive")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                    <TrashIcon aria-hidden="true" />
                    {t("deleteAction")}
                  </DropdownMenuItem>
                </MoreMenu>
              )}
            </>
          }
        />
      }
      aside={
        <div className="space-y-(--page-section-gap)">
          {editor && template !== null && shownVariant && !readOnly && isWide && (
            <>
              <DesignProperties
                campaignId={campaign.id}
                editor={editor}
                draft={draft}
                template={template}
                language={language}
                variant={shownVariant}
              />
              <LayerList editor={editor} variant={shownVariant} />
            </>
          )}
          {!editor && template !== null && shownVariant && (
            <PiecePreview
              piece={piece}
              template={template}
              language={language}
              variant={shownVariant}
              firstFormat={firstFormat}
            />
          )}
          <PropertyList title={t("campaignPieceDetails")}>
            <TextProperty
              label={t("name")}
              value={piece.name}
              maxLength={CAMPAIGN_NAME_MAX_LENGTH}
              required
              disabled={readOnly}
              onSave={rename}
            />
            <Property label={t("campaignPieceTemplate")}>
              {templateName(piece.templateId, t)}
            </Property>
            <Property label={t("versionLabel")}>{latest.number}</Property>
            <Property label={t("campaignPieceSavedBy")}>{savedBy}</Property>
            <Property label={t("campaignPieceSavedAt")}>{savedAt}</Property>
          </PropertyList>
        </div>
      }
    >
      <form
        noValidate
        className="space-y-(--page-section-gap)"
        onSubmit={(event) => {
          event.preventDefault();
          if (!readOnly && draft.dirty && !draft.conflict) void save();
        }}
      >
        {archived && (
          <CampaignNotice
            title={t(campaignArchived ? "campaignIsArchived" : "campaignPieceIsArchived")}
            urgent={draft.dirty}
            actions={
              canWrite
                ? [
                    {
                      label: t(campaignArchived ? "campaignRestore" : "campaignPieceRestore"),
                      loading: restoring,
                      onClick: () => {
                        setFailure(null);
                        void (campaignArchived
                          ? campaignStatus.toggle(campaign)
                          : pieceStatus.toggle(piece));
                      },
                    },
                  ]
                : []
            }
          >
            {t(draft.dirty ? "campaignRestoreToSave" : "campaignRestoreToEdit")}
          </CampaignNotice>
        )}
        {draft.conflict && (
          <CampaignNotice
            title={t("campaignPieceConflict", { name: savedBy, number: latest.number })}
            urgent
            actions={[
              {
                label: t("campaignPieceKeepMine"),
                loading: pending,
                disabled: readOnly,
                onClick: () => void save(latest.number),
              },
              {
                label: t("campaignPieceSeeTheirs"),
                onClick: () => setShownVersion(latest.number),
              },
              {
                label: t("campaignPieceUseTheirs"),
                disabled: pending,
                onClick: () => void startFrom(latest),
              },
            ]}
          />
        )}
        {template === null && (
          <CampaignNotice title={t("apiError_campaign_template_unknown")}>
            {t("campaignPieceTemplateUnknownHint")}
          </CampaignNotice>
        )}
        {template !== null && isOldVersion && !readOnly && !draft.conflict && (
          <CampaignNotice
            title={t("campaignPieceTemplateChanged")}
            actions={[
              {
                label: t("campaignPieceSaveWithTemplate"),
                loading: pending,
                onClick: () => void save(),
              },
            ]}
          >
            {t("campaignPieceTemplateChangedHint")}
          </CampaignNotice>
        )}
        {isOldPage && !isOldVersion && (
          <CampaignNotice
            title={t("campaignPieceOldPage")}
            actions={[{ label: t("campaignPieceReload"), onClick: () => window.location.reload() }]}
          >
            {t("campaignPieceOldPageHint")}
          </CampaignNotice>
        )}
        {failure !== null && !draft.conflict && !archived && !isOldVersion && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotSaveCampaignPiece"))} />
        )}
        {editor && template !== null ? (
          <DesignForm
            piece={piece}
            editor={editor}
            draft={draft}
            template={template}
            language={language}
            onLanguageChange={setLanguage}
            readOnly={readOnly}
            isWide={isWide}
          />
        ) : (
          <PieceForm
            campaignId={campaign.id}
            template={template}
            draft={draft}
            showsForm={template !== null && (!readOnly || draft.dirty)}
            readOnly={readOnly}
            language={language}
            onLanguageChange={setLanguage}
          />
        )}
        <ContextualSaveBar
          dirty={draft.dirty}
          pending={pending}
          disabled={readOnly || draft.conflict}
          onDiscard={() => void startFrom(latest)}
        />
      </form>
      <PieceFiles
        piece={piece}
        canRender={mayRender && !archived && template !== null}
        blocked={blockedReason}
        onRefused={answered}
        onRequested={() => draft.setProblems([])}
        focusProblem={focusProblem}
      />
      <PieceHistory
        piece={piece}
        shown={shownVersion}
        onShownChange={setShownVersion}
        onClose={() => setShownVersion(undefined)}
        onStartFrom={readOnly || template === null ? undefined : (work) => void startFrom(work)}
      />
      <DeleteModal
        deletion={deleting ? pieceDeletion(piece, () => void pieceStatus.toggle(piece)) : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => leaveDeleted(back)}
      />
    </RecordLayout>
  );
}
