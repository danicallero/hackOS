"use client";

import type { MeetingMode } from "@hackos/shared/help-desk";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleHalfIcon } from "@phosphor-icons/react/dist/csr/CircleHalf";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { FlagIcon } from "@phosphor-icons/react/dist/csr/Flag";
import { PersonSimpleWalkIcon } from "@phosphor-icons/react/dist/csr/PersonSimpleWalk";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { useId, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { ListToolbar } from "@/components/common/list-toolbar";
import { Markdown } from "@/components/common/markdown";
import { Modal } from "@/components/common/modal";
import { MoreMenu } from "@/components/common/more-menu";
import { PersonCell } from "@/components/common/person-cell";
import { SplitView, SplitViewHeader, SplitViewItem } from "@/components/common/split-view";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { useHeldList } from "@/hooks/use-held-list";
import { useSplitItem } from "@/hooks/use-split-item";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { type HelpRequest, REQUEST_STATUS } from "@/lib/help-desk";
import { type Translate, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { RequestEditor } from "./requests/request-editor";

const STATUS_ICON = {
  open: ClockIcon,
  claimed: PersonSimpleWalkIcon,
  resolved: CheckCircleIcon,
  cancelled: XCircleIcon,
};
const STATUS_TONE = {
  open: "warning",
  claimed: "success",
  resolved: "neutral",
  cancelled: "neutral",
} as const;

function requestFor(request: HelpRequest, t: Translate) {
  return request.requester?.displayName ?? t("helpDeskRemovedAccount");
}

function topicNames(request: HelpRequest, t: Translate) {
  return [
    ...request.topics.map((topic) => topic.name),
    ...(request.other ? [t("helpDeskOther")] : []),
  ].join(", ");
}

function contextLine(request: HelpRequest, t: Translate, position?: number) {
  return [
    request.challenge?.name,
    topicNames(request, t),
    request.preferSponsor ? t("helpDeskSponsorPreferred") : null,
    position ? t("helpDeskQueuePosition", { position }) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** H66 */
function meetingText(request: HelpRequest, t: Translate, concise = false) {
  if (!request.claim) return null;
  if (concise && request.claim.mode === "on_my_way")
    return t("helpDeskComingToYou", {
      name: request.claim.helper?.displayName ?? t("helpDeskRemovedAccount"),
    });
  return t(request.claim.mode === "on_my_way" ? "helpDeskComing" : "helpDeskGoTo", {
    name: request.claim.helper?.displayName ?? t("helpDeskRemovedAccount"),
    location:
      request.claim.mode === "on_my_way" ? request.location : (request.claim.meetingLocation ?? ""),
  });
}

function MeetingLine({ request, t, href }: { request: HelpRequest; t: Translate; href: string }) {
  const text = meetingText(request, t);
  const helper = request.claim?.helper;
  const name = helper?.displayName;
  const at = text && name ? text.indexOf(name) : -1;
  if (!text || !helper || !name || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <Link href={href} className="underline underline-offset-4">
        {name}
      </Link>
      {text.slice(at + name.length)}
    </>
  );
}

/** H64 */
function RequesterLink({ request, source }: { request: HelpRequest; source?: string }) {
  return (
    <Link
      href={`/help-desk/requests/${request.id}/requester${source ? `?from=${encodeURIComponent(source)}` : ""}`}
      className="underline underline-offset-4"
    >
      {request.requesterProfile?.displayName ?? request.requester?.displayName}
    </Link>
  );
}

export function RequestStatus({ request }: { request: HelpRequest }) {
  const { t } = useLocale();
  const Icon = STATUS_ICON[request.status];
  return (
    <StatusBadge tone={STATUS_TONE[request.status]} icon={<Icon aria-hidden="true" />}>
      {t(REQUEST_STATUS[request.status])}
    </StatusBadge>
  );
}

/** H64-H66: identity and location appear only in the helper inbox. */
export function RequestTable({
  requests,
  reload,
  onClaimed,
  audience,
  returnHref,
  meId,
}: {
  meId?: number;
  requests: HelpRequest[];
  returnHref?: string;
  reload: () => void;
  onClaimed?: () => void;
  audience: "helper" | "requester";
}) {
  const { t, language } = useLocale();
  const [query, setQuery] = useState("");
  const [statuses, setStatuses] = useState<string[]>([]);
  const [challenges, setChallenges] = useState<string[]>([]);
  const [handledBy, setHandledBy] = useState("all");
  const challengeOptions = [
    ...new Map(
      requests
        .flatMap((request) => (request.challenge ? [request.challenge] : []))
        .map((challenge) => [challenge.id, challenge]),
    ).values(),
  ];
  const filters: FilterDefinition[] = [
    {
      id: "status",
      label: t("helpDeskStatusColumn"),
      icon: CircleHalfIcon,
      type: "multiple",
      value: statuses,
      onChange: setStatuses,
      options: Object.entries(REQUEST_STATUS).map(([value, key]) => ({ value, label: t(key) })),
    },
    ...(audience === "helper" && meId !== undefined
      ? [
          {
            id: "handled",
            label: t("helpDeskHandledBy"),
            icon: PersonSimpleWalkIcon,
            type: "single" as const,
            value: handledBy,
            resetValue: "all",
            onChange: setHandledBy,
            options: [
              { value: "all", label: t("helpDeskHandledAll") },
              { value: "me", label: t("helpDeskHandledMe") },
            ],
          },
        ]
      : []),
    ...(challengeOptions.length
      ? [
          {
            id: "challenge",
            label: t("helpDeskChallenge"),
            icon: FlagIcon,
            type: "multiple" as const,
            value: challenges,
            onChange: setChallenges,
            options: challengeOptions.map((challenge) => ({
              value: String(challenge.id),
              label: challenge.name,
            })),
          },
        ]
      : []),
  ];
  const requestHref = (request: HelpRequest) =>
    `/help-desk/requests/${request.id}${returnHref ? `?from=${encodeURIComponent(returnHref)}` : ""}`;
  const needle = normalizeSearchText(query.trim());
  const rows = requests.filter(
    (request) =>
      (handledBy === "all" ||
        request.status === "open" ||
        request.claim?.helper?.userId === meId) &&
      (!statuses.length || statuses.includes(request.status)) &&
      (!challenges.length ||
        (request.challenge && challenges.includes(String(request.challenge.id)))) &&
      (!needle ||
        normalizeSearchText(
          [
            request.description,
            contextLine(request, t),
            ...(audience === "helper" ? [request.requester?.displayName, request.location] : []),
          ]
            .filter(Boolean)
            .join(" "),
        ).includes(needle)),
  );
  const filtered = Boolean(needle || statuses.length || challenges.length || handledBy !== "all");
  const clear = () => {
    setQuery("");
    setStatuses([]);
    setChallenges([]);
    setHandledBy("all");
  };
  const [selectedKey, setSelectedKey] = useSplitItem();
  const held = useHeldList(rows, (request) => request.id, {
    scope: JSON.stringify([needle, statuses, challenges, handledBy]),
    source: requests,
    reading: selectedKey,
  });
  const requestLink = (request: HelpRequest) => (
    <Link
      href={requestHref(request)}
      className="hover:text-foreground type-meta underline-offset-4 hover:underline"
    >
      {t("helpDeskOpenRequestPage")}
    </Link>
  );
  // H65: queue order, oldest first.
  return (
    <SplitView
      ruled={false}
      label={t("helpDeskAllRequests")}
      storageKey={`help-desk-${audience}`}
      items={held.items}
      getKey={(request) => String(request.id)}
      selectedKey={selectedKey}
      onSelectedKeyChange={setSelectedKey}
      toolbar={
        <ListToolbar
          search={{
            value: query,
            onValueChange: setQuery,
            label: t("helpDeskSearchRequests"),
            placeholder: t("helpDeskSearchRequests"),
          }}
          filters={filters}
        />
      }
      empty={
        filtered ? (
          <EmptyState
            art="search"
            title={t("noResultsLabel")}
            action={
              <Button variant="outline" onClick={clear}>
                {t("clearSearch")}
              </Button>
            }
          />
        ) : (
          <EmptyState art="inbox" title={t("helpDeskNoRequests")} />
        )
      }
      renderItem={(request) => (
        <SplitViewItem
          title={request.description}
          status={<RequestStatus request={request} />}
          meta={[
            contextLine(request, t, request.queuePosition ?? undefined),
            ...(audience === "helper" ? [requestFor(request, t), request.location] : []),
          ]
            .filter(Boolean)
            .join(", ")}
          time={
            <time dateTime={request.createdAt}>
              {formatEventDate(request.createdAt, language, "dayMonthTime")}
            </time>
          }
        />
      )}
      renderDetail={(request) => (
        <div className="space-y-(--page-section-gap)">
          {audience === "helper" ? (
            <SplitViewHeader
              title={request.requester?.displayName ?? t("helpDeskRemovedAccount")}
              facts={requestLink(request)}
            />
          ) : (
            requestLink(request)
          )}
          <RequestDetail
            request={request}
            reload={reload}
            onClaimed={onClaimed}
            source={returnHref}
          />
        </div>
      )}
    />
  );
}

export function RequestDetail({
  request,
  reload,
  onClaimed,
  source,
}: {
  request: HelpRequest;
  source?: string;
  reload: () => void;
  onClaimed?: () => void;
}) {
  const { t, language } = useLocale();
  const [pending, setPending] = useState(false);
  const [acting, setActing] = useState<"release" | "resolve" | "cancel" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function act(action: "release" | "resolve" | "cancel") {
    setPending(true);
    setActing(action);
    setError(null);
    try {
      await api.post(`/api/helpdesk/requests/${request.id}/${action}`);
      setConfirmCancel(false);
    } catch (err) {
      setError(apiErrorText(err, t, t("helpDeskActionError")));
    } finally {
      setPending(false);
      setActing(null);
      reload();
    }
  }
  const { canRelease, canEdit, canCancel } = request.viewer;
  const secondary = [
    ...(canRelease
      ? [{ id: "release", label: "helpDeskRelease", run: () => void act("release") } as const]
      : []),
    ...(canEdit
      ? [{ id: "edit", label: "helpDeskEdit", run: () => setEditing(true) } as const]
      : []),
    ...(canCancel
      ? [{ id: "cancel", label: "helpDeskCancel", run: () => setConfirmCancel(true) } as const]
      : []),
  ];
  const visible = secondary.slice(0, secondary.length > 2 ? 1 : 2);
  const inMenu = secondary.slice(visible.length);
  const meeting = meetingText(request, t);
  const helper = request.claim?.helper;
  const helperHref = `/help-desk/helpers/${helper?.userId}${source ? `?request=${request.id}&from=${encodeURIComponent(source)}` : ""}`;
  const statusAt =
    request.status === "resolved"
      ? request.resolvedAt
      : request.status === "cancelled"
        ? request.cancelledAt
        : request.status === "claimed"
          ? request.claim?.claimedAt
          : request.createdAt;

  const rows = [
    {
      id: "for",
      label: t("helpDeskFor"),
      value: !request.requesterProfile ? (
        requestFor(request, t)
      ) : (
        <RequesterLink request={request} source={source} />
      ),
    },
    { id: "where", label: t("helpDeskWhere"), value: request.location },
    {
      id: "topics",
      label: t("helpDeskCategories"),
      value: topicNames(request, t),
    },
    ...(request.challenge
      ? [{ id: "challenge", label: t("helpDeskChallenge"), value: request.challenge.name }]
      : []),
    {
      id: "statusAt",
      label: t(REQUEST_STATUS[request.status]),
      value: (
        <time dateTime={statusAt ?? request.createdAt}>
          {formatEventDate(statusAt ?? request.createdAt, language, "dateTime")}
        </time>
      ),
    },
  ];
  return (
    <article className="space-y-(--page-section-gap)">
      <div className="space-y-3">
        <RequestStatus request={request} />
        <Markdown>{request.description}</Markdown>
        {meeting ? (
          <p className="font-medium text-pretty" role="status">
            <MeetingLine request={request} t={t} href={helperHref} />
          </p>
        ) : null}
        {request.status === "open" && request.queuePosition ? (
          <p className="text-muted-foreground text-sm">
            {t("helpDeskQueuePosition", { position: request.queuePosition })}
          </p>
        ) : null}
        {request.preferSponsor ? (
          <p className="text-muted-foreground text-sm">{t("helpDeskSponsorPreferred")}</p>
        ) : null}
        {request.status === "open" && request.routing === "none" && request.viewer.canCancel ? (
          <EmptyState art="clock" inline title={t("helpDeskNoAudience")} />
        ) : null}
        {request.status === "open" && request.routing === "fallback" ? (
          <p className="text-muted-foreground text-sm">{t("helpDeskFallback")}</p>
        ) : null}
      </div>
      {request.claim ? (
        <section aria-label={t("helpDeskHelperColumn")} className="space-y-2">
          <h2 className="type-section-title">{t("helpDeskHelperColumn")}</h2>
          {helper ? (
            <Link
              href={helperHref}
              className="focus-visible:ring-ring block min-w-0 rounded-control py-2 outline-none hover:underline focus-visible:ring-2"
            >
              <PersonCell
                size="lg"
                wrap
                userId={helper.userId}
                name={helper.displayName}
                image={helper.photoUrl}
                meta={[helper.visibleRoleName, helper.affiliation].filter(Boolean).join(", ")}
              />
            </Link>
          ) : (
            <p className="text-muted-foreground text-sm">{t("helpDeskRemovedAccount")}</p>
          )}
        </section>
      ) : null}
      <dl className="divide-y divide-border/60 border-y border-border/60">
        {rows.map((row) => (
          <div
            key={row.id}
            className="grid min-w-0 gap-1 py-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4"
          >
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 wrap-anywhere">{row.value}</dd>
          </div>
        ))}
      </dl>
      <ActionGroup>
        {request.viewer.canResolve ? (
          <Button
            disabled={pending}
            loading={acting === "resolve"}
            onClick={() => void act("resolve")}
          >
            {t("helpDeskResolve")}
          </Button>
        ) : null}
        {request.viewer.canClaim ? (
          <ClaimAction request={request} reload={reload} onClaimed={onClaimed} />
        ) : null}
        {visible.map((action) => (
          <Button
            key={action.id}
            variant="outline"
            disabled={pending}
            loading={acting === action.id}
            onClick={action.run}
          >
            {t(action.label)}
          </Button>
        ))}
        {inMenu.length > 0 ? (
          <MoreMenu disabled={pending}>
            {inMenu.map((action) => (
              <DropdownMenuItem
                key={action.id}
                variant={action.id === "cancel" ? "destructive" : "default"}
                onSelect={action.run}
              >
                {t(action.label)}
              </DropdownMenuItem>
            ))}
          </MoreMenu>
        ) : null}
      </ActionGroup>
      {error ? <ContextualError message={error} /> : null}
      <RequestEditor
        open={editing}
        onOpenChange={setEditing}
        request={request}
        onSaved={() => {
          setEditing(false);
          reload();
        }}
      />
      <AlertModal
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={t("helpDeskCancelQuestion")}
        description={t("helpDeskCancelConsequence")}
        cancelLabel={t("helpDeskKeepRequest")}
        confirmLabel={t("helpDeskCancel")}
        destructive
        pending={pending}
        onConfirm={() => void act("cancel")}
      />
    </article>
  );
}

/** H66: a lost concurrent claim stays visible and refreshes. */
export function ClaimAction({
  request,
  reload,
  onClaimed,
}: {
  request: HelpRequest;
  reload: () => void;
  onClaimed?: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<MeetingMode>("on_my_way");
  const [location, setLocation] = useState("");
  const [locationMissing, setLocationMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function claim() {
    setPending(true);
    setError(null);
    try {
      await api.post(`/api/helpdesk/requests/${request.id}/claim`, {
        mode,
        ...(mode === "meet_at" ? { meetingLocation: location.trim() } : {}),
      });
      setOpen(false);
      onClaimed?.();
    } catch (err) {
      setError(
        err instanceof ApiError &&
          (err.code === "help_request_already_claimed" ||
            (err.details as { code?: string })?.code === "help_request_already_claimed")
          ? t("helpDeskClaimConflict")
          : apiErrorText(err, t, t("helpDeskActionError")),
      );
    } finally {
      setPending(false);
      reload();
    }
  }
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("helpDeskClaim")}</Button>
      <Modal
        open={open}
        pending={pending}
        onOpenChange={setOpen}
        size="sm"
        title={t("helpDeskClaim")}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton form={id} pending={pending}>
              {t("helpDeskClaim")}
            </SubmitButton>
          </>
        }
      >
        <form
          id={id}
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (mode === "meet_at" && !location.trim()) {
              setLocationMissing(true);
              focusFirstInvalid(event.currentTarget);
              return;
            }
            void claim();
          }}
        >
          <p className="text-sm wrap-anywhere">
            {request.description}
            <span className="text-muted-foreground block">{request.location}</span>
          </p>
          <fieldset disabled={pending} className="space-y-2">
            <RadioGroup
              label={t("helpDeskClaim")}
              name={`${id}-mode`}
              value={mode}
              onValueChange={setMode}
            >
              <RadioOption value="on_my_way" label={t("helpDeskOnWay")} />
              <RadioOption value="meet_at" label={t("helpDeskMeetAt")} />
            </RadioGroup>
            {mode === "meet_at" ? (
              <div className="space-y-2 pt-2">
                <Label htmlFor={`${id}-destination`} required>
                  {t("helpDeskDestination")}
                </Label>
                <Input
                  id={`${id}-destination`}
                  required
                  maxLength={120}
                  value={location}
                  onChange={(event) => {
                    setLocation(event.target.value);
                    setLocationMissing(false);
                  }}
                  aria-invalid={locationMissing}
                  aria-describedby={locationMissing ? `${id}-destination-error` : undefined}
                />
                {locationMissing && (
                  <FieldError id={`${id}-destination-error`}>{t("fieldRequired")}</FieldError>
                )}
              </div>
            ) : null}
          </fieldset>
          {error ? <ContextualError message={error} /> : null}
        </form>
      </Modal>
      {error && !open ? <ContextualError message={error} /> : null}
    </>
  );
}
