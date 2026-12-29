"use client";

import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import type { ReactNode } from "react";
import { useState } from "react";
import { CountChip } from "@/components/common/count-chip";
import { DataTable } from "@/components/common/data-table";
import { EMPTY_ART_KINDS, type EmptyArtKind } from "@/components/common/empty-art";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { MobileFacts } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PartOfTotal } from "@/components/common/part-of-total";
import { PublicationCell, VisibilityBadge } from "@/components/common/publication-status";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { RoleDot } from "@/components/common/role-dot";
import { ContainedStatusContext, RowStatus, StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { WinnerBadge, WinnerMedal } from "@/components/common/winner-badge";
import { RoomStatus } from "@/components/queue/room-status";
import { Alert, AlertAction } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { QueueStatus } from "@/lib/queue";
import { toast } from "@/lib/toast";
import {
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { ALERT_VARIANTS, TONES, union } from "./doc-props";
import { COUNTDOWN_RULE, MESSAGE_ACTION_RULE, MESSAGE_PLACE } from "./docs-feedback";
import { PersonStatus } from "./people-demo";
import { designSystemHref, SAMPLE_PEOPLE } from "./samples";

const TONE_LABEL = {
  neutral: "hiddenOption",
  brand: "queueStatusPresenting",
  success: "designSystemSampleOnTarget",
  warning: "pendingVerification",
  danger: "queueStatusDisqualified",
  info: "challengeReviewDraft",
} as const satisfies Record<(typeof TONES)[number], MessageKey>;

const QUEUE_STATUSES = [
  "waiting",
  "called",
  "in_room",
  "presenting",
  "completed",
  "disqualified",
] as const satisfies readonly QueueStatus[];

/** Far enough ahead to stay scheduled. */
const REVEAL_DATE = "2099-02-12T10:00:00Z";

/** Each domain owns its words and tones; all of them render `StatusBadge`. */
function BadgeVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      {TONES.map((tone) => (
        <MatrixRow key={tone} label={tone}>
          <span className="w-40">
            <StatusBadge tone={tone}>{t(TONE_LABEL[tone])}</StatusBadge>
          </span>
          <ContainedStatusContext value={true}>
            <StatusBadge tone={tone}>{t(TONE_LABEL[tone])}</StatusBadge>
          </ContainedStatusContext>
        </MatrixRow>
      ))}
      <MatrixRow label="RowStatus">
        <ul className="w-full divide-y divide-border">
          {SAMPLE_PEOPLE.slice(0, 3).map((person) => (
            <li key={person.id} className="flex min-h-control items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate">{person.name}</span>
              <RowStatus>
                <PersonStatus confirmed={person.confirmed} />
              </RowStatus>
            </li>
          ))}
        </ul>
      </MatrixRow>
      <MatrixRow label="icon">
        <StatusBadge tone="warning" icon={<ClockIcon aria-hidden="true" />}>
          {t("pendingVerification")}
        </StatusBadge>
      </MatrixRow>
      <MatrixRow label="QueueStatusBadge">
        {QUEUE_STATUSES.map((status) => (
          <QueueStatusBadge key={status} status={status} />
        ))}
      </MatrixRow>
      <MatrixRow label="ReviewStatusBadge">
        <ReviewStatusBadge status={null} />
        <ReviewStatusBadge status="draft" />
        <ReviewStatusBadge status="submitted" score={8} />
      </MatrixRow>
      <MatrixRow label="RoomStatus">
        <RoomStatus status="active" />
        <RoomStatus status="paused" />
      </MatrixRow>
      <MatrixRow label="VisibilityBadge">
        <VisibilityBadge visibility="visible" />
        <VisibilityBadge visibility="hidden" />
        <VisibilityBadge visibility="hidden" availableFrom={REVEAL_DATE} />
      </MatrixRow>
      <MatrixRow label="WinnerBadge">
        <WinnerBadge challenge={t("designSystemSampleChallenge")} />
      </MatrixRow>
      <MatrixRow label="RoleDot">
        <RoleDot color="var(--success)" />
        <RoleDot color={null} />
      </MatrixRow>
      <MatrixRow label="WinnerMedal">
        <WinnerMedal className="size-6" />
      </MatrixRow>
      <MatrixRow label="PublicationCell">
        <PublicationCell visibility="hidden" availableFrom={REVEAL_DATE} />
      </MatrixRow>
    </Preview>
  );
}

function BadgeLine({ badge }: { badge?: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="type-label">{"Ada Lovelace"}</span>
      {badge}
    </p>
  );
}

function PausedAsWarning() {
  const { t } = useLocale();
  return <StatusBadge tone="warning">{t("roomStatusPaused")}</StatusBadge>;
}

function CalledAsSuccess() {
  const { t } = useLocale();
  return <StatusBadge tone="success">{t("queueStatusCalled")}</StatusBadge>;
}

function BadgePreview() {
  const { t } = useLocale();
  return (
    <Preview>
      <BadgeLine
        badge={<StatusBadge tone="warning">{t("designSystemSamplePending")}</StatusBadge>}
      />
    </Preview>
  );
}

/** Drawn with the real header, whose `state` is the only place that contains a status. */
export function StatusPlacement({ misplaced = false }: { misplaced?: boolean }) {
  const { t } = useLocale();
  const status = <StatusBadge tone="warning">{t("designSystemSamplePending")}</StatusBadge>;
  return (
    <PageHeader
      headingLevel={2}
      reserveNavigation={false}
      title="Ada"
      className="w-full"
      state={misplaced ? undefined : status}
      meta={<span className="type-meta">ada@example.com</span>}
      primaryAction={
        <>
          {misplaced && status}
          <Button variant="outline">{t("edit")}</Button>
        </>
      }
    />
  );
}

function StatusTable({ glued = false }: { glued?: boolean }) {
  const { t } = useLocale();
  return (
    <DataTable
      label={t("designSystemSamplePeople")}
      columns={[
        {
          id: "name",
          header: t("name"),
          cell: (person) => (
            <span className="flex items-center gap-2">
              <span className="truncate type-row-title">{person.name}</span>
              {glued && <PersonStatus confirmed={person.confirmed} />}
            </span>
          ),
        },
        ...(glued
          ? []
          : [
              {
                id: "status",
                header: t("statusColumn"),
                width: "w-1/2",
                cell: (person: (typeof SAMPLE_PEOPLE)[number]) => (
                  <PersonStatus confirmed={person.confirmed} />
                ),
              },
            ]),
      ]}
      data={SAMPLE_PEOPLE.slice(0, 3)}
      getRowId={(person) => person.id}
      className="w-full"
      empty={{ title: t("designSystemSampleEmpty"), art: "contacts" }}
    />
  );
}

function BadgeGuideline({ metadata }: { metadata?: boolean }) {
  const { t } = useLocale();
  return (
    <BadgeLine
      badge={
        metadata ? (
          <StatusBadge tone="info">{t("designSystemSampleVolunteer")}</StatusBadge>
        ) : (
          <StatusBadge tone="warning">{t("designSystemSamplePending")}</StatusBadge>
        )
      }
    />
  );
}

function ExpectedState({ every = false }: { every?: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="w-full divide-y divide-border">
      {SAMPLE_PEOPLE.slice(0, 3).map((person) => (
        <li key={person.id} className="flex min-h-control items-center gap-3 text-sm">
          <span className="min-w-0 flex-1 truncate">{person.name}</span>
          <RowStatus>
            {every && person.confirmed ? (
              <StatusBadge tone="success">{t("confirmed")}</StatusBadge>
            ) : (
              <PersonStatus confirmed={person.confirmed} />
            )}
          </RowStatus>
        </li>
      ))}
    </ul>
  );
}

function WinnerLine({ placed = false }: { placed?: boolean }) {
  const { t } = useLocale();
  const challenge = t("designSystemSampleChallenge");
  return placed ? (
    <StatusBadge tone="success" icon={<TrophyIcon aria-hidden="true" weight="fill" />}>
      {t("rankLabel", { rank: 2 })}, {challenge}
    </StatusBadge>
  ) : (
    <WinnerBadge challenge={challenge} />
  );
}

function WinnerPrizes({ counted = false }: { counted?: boolean }) {
  const { t } = useLocale();
  const [first, second, other] = [
    t("designSystemSampleChallenge"),
    t("designSystemSampleChallengeSecond"),
    t("designSystemSampleChallengeThird"),
  ];
  return counted ? (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <WinnerBadge challenge={first} />
      {"+2"}
    </p>
  ) : (
    <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
      <WinnerBadge challenge={first} />
      <WinnerBadge challenge={second} />
      <p>{t("projectAlsoEntered", { challenges: other })}</p>
    </div>
  );
}

export const STATUS_BADGE_DOC: ComponentDoc = {
  purpose: "dsDocStatusBadgePurpose",
  usage: "dsDocStatusBadgeUsage",
  variantNotes: [
    { label: "neutral", text: "dsVariantStatusBadgeNeutral" },
    { label: "brand", text: "dsVariantStatusBadgeBrand" },
    { label: "success", text: "dsVariantStatusBadgeSuccess" },
    { label: "warning", text: "dsVariantStatusBadgeWarning" },
    { label: "danger", text: "dsVariantStatusBadgeDanger" },
    { label: "info", text: "dsVariantStatusBadgeInfo" },
  ],
  related: ["page-header", "data-table", "count-chip", "connection-indicator"],
  accessibility: "dsDocStatusBadgeA11y",
  playground: (values) => (
    <StatusBadge tone={values.tone as (typeof TONES)[number]}>{values.children}</StatusBadge>
  ),
  preview: <BadgePreview />,
  variants: <BadgeVariants />,
  props: [
    {
      name: "tone",
      type: union(TONES),
      values: TONES,
      default: '"neutral"',
      description: "dsPropStatusBadgeTone",
    },
    prop("icon", "ReactNode", "dsPropStatusBadgeIcon"),
    {
      ...requiredProp("children", "ReactNode", "dsPropStatusBadgeChildren"),
      sample: "queueStatusWaiting",
    },
    prop("className", "string", "dsPropClassName"),
    requiredProp("RowStatus children", "ReactNode", "dsPropRowStatusChildren"),
    prop("RowStatus className", "string", "dsPropClassName"),
    requiredProp("QueueStatusBadge status", "QueueStatus | string", "dsPropQueueStatusStatus"),
    requiredProp(
      "ReviewStatusBadge status",
      '"draft" | "submitted" | null',
      "dsPropReviewStatusStatus",
    ),
    prop("ReviewStatusBadge score", "number | null", "dsPropReviewStatusScore"),
    requiredProp("RoleDot color", "string | null", "dsPropRoleDotColor"),
    requiredProp("WinnerBadge challenge", "string", "dsPropWinnerBadgeChallenge"),
    requiredProp(
      "VisibilityBadge visibility",
      '"visible" | "hidden"',
      "dsPropPublicationStatusVisibility",
    ),
    prop(
      "VisibilityBadge availableFrom",
      "string (ISO date) | null",
      "dsPropPublicationStatusFrom",
    ),
    requiredProp(
      "PublicationCell visibility",
      '"visible" | "hidden"',
      "dsPropPublicationStatusVisibility",
    ),
    requiredProp(
      "PublicationCell availableFrom",
      "string (ISO date) | null",
      "dsPropPublicationStatusFrom",
    ),
  ],
  guidelines: [
    {
      rule: "dsRuleStatusException",
      do: { text: "dsRuleStatusExceptionDo", demo: <ExpectedState /> },
      dont: { text: "dsRuleStatusExceptionDont", demo: <ExpectedState every /> },
    },
    {
      rule: "dsRuleStatusChosen",
      why: "dsRuleStatusChosenWhy",
      do: { text: "dsRuleStatusChosenDo", demo: <RoomStatus status="paused" /> },
      dont: { text: "dsRuleStatusChosenDont", demo: <PausedAsWarning /> },
    },
    {
      rule: "dsRuleQueueStage",
      why: "dsRuleQueueStageWhy",
      do: { text: "dsRuleQueueStageDo", demo: <QueueStatusBadge status="called" /> },
      dont: { text: "dsRuleQueueStageDont", demo: <CalledAsSuccess /> },
    },
    {
      rule: "dsDocStatusBadgeRulePlace",
      do: { text: "dsDocStatusBadgeDoPlace", demo: <StatusPlacement /> },
      dont: { text: "dsDocStatusBadgeDontPlace", demo: <StatusPlacement misplaced /> },
    },
    {
      rule: "dsDocStatusBadgeRuleTable",
      do: { text: "dsDocStatusBadgeDoTable", demo: <StatusTable /> },
      dont: { text: "dsDocStatusBadgeDontTable", demo: <StatusTable glued /> },
    },
    {
      rule: "dsRuleWinnerWhich",
      why: "dsRuleWinnerWhichWhy",
      do: { text: "dsRuleWinnerWhichDo", demo: <WinnerPrizes /> },
      dont: { text: "dsRuleWinnerWhichDont", demo: <WinnerPrizes counted /> },
    },
    {
      rule: "dsRuleWinnerPlace",
      why: "dsRuleWinnerPlaceWhy",
      do: { text: "dsRuleWinnerPlaceDo", demo: <WinnerLine /> },
      dont: { text: "dsRuleWinnerPlaceDont", demo: <WinnerLine placed /> },
    },
    {
      do: { text: "dsDocStatusBadgeDo1", demo: <BadgeGuideline /> },
      dont: { text: "dsDocStatusBadgeDont1", demo: <BadgeGuideline metadata /> },
    },
  ],
};

function PendingTabs({ count = 4 }: { count?: number }) {
  const { t } = useLocale();
  return (
    <div className="w-full min-w-0">
      <UnderlineNav
        label={t("helpDeskTitle")}
        items={[
          { label: t("rooms"), href: designSystemHref("count-chip"), current: true },
          {
            label: t("helpDeskRequests"),
            href: designSystemHref("underline-nav"),
            current: false,
            count,
          },
        ]}
      />
    </div>
  );
}

function CountVariants() {
  return (
    <Preview className="block space-y-3">
      <MatrixRow label="1, 12, 128">
        {[1, 12, 128].map((count) => (
          <CountChip key={count}>{count}</CountChip>
        ))}
      </MatrixRow>
      <MatrixRow label="PartOfTotal">
        <EvaluatedSample />
      </MatrixRow>
      <MatrixRow label="UnderlineNav">
        <PendingTabs />
      </MatrixRow>
    </Preview>
  );
}

function EvaluatedSample({ bare = false }: { bare?: boolean }) {
  const { t } = useLocale();
  return (
    <MobileFacts
      items={[
        {
          id: "teams",
          label: t("queueTeams"),
          value: bare ? (
            12
          ) : (
            <PartOfTotal
              part={3}
              total={12}
              label={t("judgingEvaluatedOf", { done: 3, total: 12 })}
            />
          ),
        },
      ]}
    />
  );
}

function ListedTotal() {
  const { t } = useLocale();
  return (
    <div className="w-full">
      <p className="heading-pair type-section-title">
        {t("rooms")}
        <CountChip>{2}</CountChip>
      </p>
      <ul className="divide-y divide-border text-sm">
        {["2.1", "2.2"].map((room) => (
          <li key={room} className="flex min-h-control items-center">
            {room}
          </li>
        ))}
      </ul>
    </div>
  );
}

export const COUNT_CHIP_DOC: ComponentDoc = {
  purpose: "dsDocCountChipPurpose",
  usage: "dsDocCountChipUsage",
  related: ["status-badge", "underline-nav", "page-header"],
  accessibility: "dsDocCountChipA11y",
  preview: (
    <Preview>
      <PendingTabs />
    </Preview>
  ),
  variants: <CountVariants />,
  props: [
    prop("children", "ReactNode", "dsPropCountChipChildren"),
    prop("className", "string", "dsPropClassName"),
    requiredProp("PartOfTotal part / total", "number", "dsPropPartOfTotalNumbers"),
    requiredProp("PartOfTotal label", "string", "dsPropPartOfTotalLabel"),
  ],
  guidelines: [
    {
      do: { text: "dsDocCountChipDo1", demo: <PendingTabs /> },
      dont: { text: "dsDocCountChipDont1", demo: <ListedTotal /> },
    },
    {
      rule: "dsRulePartOfTotal",
      do: { text: "dsRulePartOfTotalDo", demo: <EvaluatedSample /> },
      dont: { text: "dsRulePartOfTotalDont", demo: <EvaluatedSample bare /> },
    },
  ],
};

/** One message the app really shows for each variant. */
function SampleAlert({ variant }: { variant: (typeof ALERT_VARIANTS)[number] }) {
  const { t } = useLocale();
  if (variant === "destructive")
    return (
      <Alert variant="destructive" title={t("resetJudgingDataWarning")}>
        {t("resetJudgingDataUseOnlyWhenNeeded")}
      </Alert>
    );
  if (variant === "warning")
    return (
      <Alert variant="warning" role="status" title={t("waitlistFormTitle")}>
        {t("waitlistFormDesc")}
      </Alert>
    );
  if (variant === "success")
    return (
      <Alert variant="success">
        {t("applicationSubmissionNoticeDecision", { sender: "hello@example.com" })}
      </Alert>
    );
  return <Alert title={t("declinedThisPlaceTitle")}>{t("declinedThisPlaceDesc")}</Alert>;
}

function AlertPlayground({ values }: { values: PlaygroundValues }) {
  return (
    <Alert variant={values.variant as (typeof ALERT_VARIANTS)[number]} title={String(values.title)}>
      {values.children}
    </Alert>
  );
}

function AlertGuideline({ repeats }: { repeats?: boolean }) {
  const { t } = useLocale();
  return (
    <Alert title={t("declinedThisPlaceTitle")}>
      {t(repeats ? "declinedThisPlaceTitle" : "declinedThisPlaceDesc")}
    </Alert>
  );
}

function OutdatedForm() {
  const { t } = useLocale();
  return (
    <Alert
      variant="warning"
      role="status"
      action={
        <AlertAction onClick={() => toast.info(t("surfaceDecisionHelp"))}>
          {t("sharedQueueRebuildForm")}
        </AlertAction>
      }
    >
      {t("sharedQueueFormOutdated")}
    </Alert>
  );
}

function ClosableNotice() {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  return open ? (
    <Alert onDismiss={() => setOpen(false)}>{t("responseLinkUnavailable")}</Alert>
  ) : (
    <Button variant="outline" onClick={() => setOpen(true)}>
      {t("designSystemReset")}
    </Button>
  );
}

export const ALERT_DOC: ComponentDoc = {
  purpose: "dsDocAlertPurpose",
  usage: "dsDocAlertUsage",
  variantNotes: [
    { label: "default", text: "dsVariantAlertDefault" },
    { label: "destructive", text: "dsVariantAlertDestructive" },
    { label: "warning", text: "dsVariantAlertWarning" },
    { label: "success", text: "dsVariantAlertSuccess" },
  ],
  related: [
    "messages",
    "contextual-error",
    "outcome-panel",
    "toast",
    "alert-modal",
    "shell-banner",
  ],
  accessibility: "dsDocAlertA11y",
  position: MESSAGE_PLACE,
  playground: (values) => <AlertPlayground values={values} />,
  preview: (
    <Preview>
      <SampleAlert variant="warning" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-4">
      {ALERT_VARIANTS.map((variant) => (
        <MatrixRow key={variant} label={variant}>
          <SampleAlert variant={variant} />
        </MatrixRow>
      ))}
      <MatrixRow label="action">
        <OutdatedForm />
      </MatrixRow>
      <MatrixRow label="onDismiss">
        <ClosableNotice />
      </MatrixRow>
    </Preview>
  ),
  props: [
    {
      name: "variant",
      type: union(ALERT_VARIANTS),
      values: ALERT_VARIANTS,
      default: '"default"',
      description: "dsPropAlertVariant",
    },
    prop("role", '"alert" | "status" | "none"', "dsPropAlertRole"),
    { ...prop("title", "ReactNode", "dsPropAlertTitle"), sample: "confirmationExpiredTitle" },
    { ...prop("children", "ReactNode", "dsPropAlertChildren"), sample: "confirmationExpiredDesc" },
    prop("action", "ReactNode", "dsPropAlertAction"),
    prop("onDismiss", "() => void", "dsPropAlertDismiss"),
    prop("icon", "ReactNode", "dsPropAlertIcon"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocAlertDo1", demo: <AlertGuideline /> },
      dont: { text: "dsDocAlertDont1", demo: <AlertGuideline repeats /> },
    },
    MESSAGE_ACTION_RULE,
    COUNTDOWN_RULE,
  ],
};

function NoRooms({ crowded }: { crowded?: boolean }) {
  const { t } = useLocale();
  return (
    <EmptyState
      inline
      art="folder"
      title={t("noRoomsYet")}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button>{t("createRoom")}</Button>
          {crowded && <Button>{t("clearFilters")}</Button>}
        </div>
      }
    />
  );
}

function EmptyPreview() {
  const { t } = useLocale();
  return (
    <Preview>
      <EmptyState
        art="search"
        title={t("noResultsLabel")}
        action={<Button variant="outline">{t("clearFilters")}</Button>}
      />
    </Preview>
  );
}

function EmptyVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="inline">
        <NoRooms />
      </MatrixRow>
      <MatrixRow label="description">
        <EmptyState
          inline
          art="locked"
          title={t("declinedThisPlaceTitle")}
          description={t("declinedThisPlaceDesc")}
        />
      </MatrixRow>
      <MatrixRow label="EmptyLine">
        <EmptyLine className="w-full">{t("noMatches")}</EmptyLine>
      </MatrixRow>
    </Preview>
  );
}

export const EMPTY_STATE_DOC: ComponentDoc = {
  purpose: "dsDocEmptyStatePurpose",
  usage: "dsDocEmptyStateUsage",
  related: ["messages", "load-failure", "skeleton", "outcome-panel", "illustrations"],
  accessibility: "dsDocEmptyStateA11y",
  playground: (values) => (
    <EmptyState
      title={String(values.title)}
      description={String(values.description)}
      art={values.art as EmptyArtKind}
      inline={values.inline === true}
    />
  ),
  preview: <EmptyPreview />,
  variants: <EmptyVariants />,
  props: [
    {
      ...requiredProp("title", "string", "dsPropEmptyStateTitle"),
      sample: "declinedThisPlaceTitle",
    },
    {
      ...requiredProp("art", "EmptyArtKind", "dsPropEmptyStateArt"),
      values: EMPTY_ART_KINDS,
    },
    {
      name: "description",
      type: "string",
      description: "dsPropEmptyStateDescription",
      sample: "declinedThisPlaceDesc",
    },
    prop("action", "ReactNode", "dsPropEmptyStateAction"),
    prop("inline", "boolean", "dsPropEmptyStateInline"),
    prop("className", "string", "dsPropClassName"),
    requiredProp("EmptyLine children", "string", "dsPropEmptyLineChildren"),
    prop("EmptyLine className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocEmptyStateDo1", demo: <NoRooms /> },
      dont: { text: "dsDocEmptyStateDont1", demo: <NoRooms crowded /> },
    },
  ],
};
