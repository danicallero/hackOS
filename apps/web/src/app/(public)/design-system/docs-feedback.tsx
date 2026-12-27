"use client";

import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { FormActions } from "@/components/common/form-actions";
import { ConnectionIndicator, LiveBar } from "@/components/common/live-bar";
import { LoadFailure } from "@/components/common/load-failure";
import { SaveStatus } from "@/components/common/save-status";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert, AlertAction } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { showErrorToast, toast } from "@/lib/toast";
import {
  booleanProp,
  type ComponentDoc,
  type Guideline,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { union } from "./doc-props";
import { FORBIDDEN, SAMPLE_PEOPLE, UNAVAILABLE } from "./samples";
import { useDemoRequest } from "./use-demo-request";
import { WindowFrame } from "./window-frame";

const TEAM = SAMPLE_PEOPLE.slice(0, 3);

function TeamRows() {
  return (
    <ul className="w-full divide-y border-y">
      {TEAM.map((person) => (
        <li key={person.id} className="flex min-h-12 items-center text-sm">
          {person.name}
        </li>
      ))}
    </ul>
  );
}

function Retrying({ busy }: { busy: boolean }) {
  const { t } = useLocale();
  return (
    <ContextualError
      className="w-full"
      message={t("couldNotMoveQueueTeam")}
      error={UNAVAILABLE}
      retrying={busy}
      onRetry={async () => {}}
    />
  );
}

function LoudAction({ loud }: { loud?: boolean }) {
  const { t } = useLocale();
  return (
    <Alert
      variant="warning"
      role="status"
      action={
        loud ? (
          <Button>{t("sharedQueueRebuildForm")}</Button>
        ) : (
          <AlertAction>{t("sharedQueueRebuildForm")}</AlertAction>
        )
      }
    >
      {t("sharedQueueFormOutdated")}
    </Alert>
  );
}

export const MESSAGE_ACTION_RULE: Guideline = {
  rule: "dsRuleMessageAction",
  why: "dsRuleMessageActionWhy",
  do: { text: "dsRuleMessageActionDo", demo: <LoudAction /> },
  dont: { text: "dsRuleMessageActionDont", demo: <LoudAction loud /> },
};

function FailedMove({ below }: { below?: boolean }) {
  const { t } = useLocale();
  const message = <ContextualError message={t("couldNotMoveQueueTeam")} />;
  return (
    <div className="w-full space-y-3">
      {!below && message}
      <TeamRows />
      {below && message}
    </div>
  );
}

export const MESSAGE_PLACE: readonly Guideline[] = [
  {
    rule: "dsRuleMessagePlace",
    why: "dsRuleMessagePlaceWhy",
    do: { text: "dsRuleMessagePlaceDo", demo: <FailedMove /> },
    dont: { text: "dsRuleMessagePlaceDont", demo: <FailedMove below /> },
  },
];

const RETRY_RULE: Guideline = {
  rule: "dsRuleRetryBusy",
  why: "dsRuleRetryBusyWhy",
  do: { text: "dsRuleRetryBusyDo", demo: <Retrying busy /> },
  dont: { text: "dsRuleRetryBusyDont", demo: <Retrying busy={false} /> },
};

export function Countdown({ announced }: { announced?: boolean }) {
  const { t } = useLocale();
  const seconds = t("resendIn", { seconds: 42 });
  return announced ? (
    <p className="text-sm">{`${t("emailNotVerifiedShort")} ${seconds}`}</p>
  ) : (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <p className="text-sm">{t("emailNotVerifiedShort")}</p>
      <Button variant="outline" disabled>
        {seconds}
      </Button>
    </div>
  );
}

export const COUNTDOWN_RULE: Guideline = {
  rule: "dsRuleCountdown",
  why: "dsRuleCountdownWhy",
  do: { text: "dsRuleCountdownDo", demo: <Countdown /> },
  dont: { text: "dsRuleCountdownDont", demo: <Countdown announced /> },
};

function FailedRefresh() {
  const { t } = useLocale();
  const [stale, setStale] = useState(false);
  const [retrying, retry] = useDemoRequest();
  return (
    <Preview className="block space-y-3">
      <Button variant="outline" disabled={stale} onClick={() => setStale(true)}>
        {t("designSystemSampleFailRefresh")}
      </Button>
      <TeamRows />
      {stale && (
        <StaleDataNotice
          error={UNAVAILABLE}
          retrying={retrying}
          onRetry={() => retry(() => setStale(false))}
        />
      )}
    </Preview>
  );
}

function ContainedStaleData({ blank }: { blank?: boolean }) {
  const { t } = useLocale();
  const [stale, setStale] = useState(true);
  const [retrying, retry] = useDemoRequest();
  return (
    <WindowFrame className="min-h-64 pb-28">
      {blank ? (
        <EmptyState inline art="contacts" title={t("designSystemSampleEmpty")} />
      ) : (
        <>
          <TeamRows />
          {stale && (
            <StaleDataNotice
              error={UNAVAILABLE}
              retrying={retrying}
              onRetry={() => retry(() => setStale(false))}
            />
          )}
        </>
      )}
    </WindowFrame>
  );
}

export const STALE_DATA_DOC: ComponentDoc = {
  purpose: "dsDocStaleDataPurpose",
  usage: "dsDocStaleDataUsage",
  accessibility: "dsDocStaleDataA11y",
  preview: <FailedRefresh />,
  props: [
    requiredProp("error", "unknown", "dsPropRetryError"),
    requiredProp("onRetry", "() => Promise<unknown>", "dsPropStaleDataRetry"),
    booleanProp("retrying", "dsPropContextualErrorRetrying"),
  ],
  guidelines: [
    {
      rule: "dsRuleStaleKeep",
      why: "dsRuleStaleKeepWhy",
      do: { text: "dsDocStaleDataDo1", demo: <ContainedStaleData /> },
      dont: { text: "dsDocStaleDataDont1", demo: <ContainedStaleData blank /> },
    },
    RETRY_RULE,
  ],
  related: ["messages", "contextual-error", "connection-indicator"],
};

function LiveRoom() {
  const { t } = useLocale();
  const [connected, setConnected] = useState(true);
  const id = useId();
  return (
    <Preview className="block space-y-4">
      <LiveBar
        scope={<span className="type-label">{t("designSystemSampleRoom")}</span>}
        connected={connected}
        className="static"
      />
      <Label htmlFor={id} className="font-normal">
        <Checkbox
          id={id}
          checked={connected}
          onCheckedChange={(checked) => setConnected(checked === true)}
        />
        connected
      </Label>
    </Preview>
  );
}

function ColourOnly() {
  const { t } = useLocale();
  return (
    <StatusBadge tone="warning">
      <span className="sr-only">{t("liveReconnecting")}</span>
    </StatusBadge>
  );
}

export const CONNECTION_DOC: ComponentDoc = {
  purpose: "dsDocConnectionPurpose",
  usage: "dsDocConnectionUsage",
  accessibility: "dsDocConnectionA11y",
  preview: <LiveRoom />,
  states: (
    <Preview className="block space-y-3">
      <MatrixRow label="connected">
        <ConnectionIndicator connected />
      </MatrixRow>
      <MatrixRow label="connected={false}">
        <ConnectionIndicator connected={false} />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("connected", "boolean", "dsPropConnectionConnected"),
    prop("hasConnected", "boolean", "dsPropConnectionHasConnected", "true"),
  ],
  guidelines: [
    {
      do: { text: "dsDocConnectionDo1", demo: <ConnectionIndicator connected={false} /> },
      dont: { text: "dsDocConnectionDont1", demo: <ColourOnly /> },
    },
  ],
  related: ["stale-data-notice", "status-badge"],
};

function MoveTeam() {
  const { t } = useLocale();
  const [failed, setFailed] = useState(true);
  const [retrying, retry] = useDemoRequest();
  return (
    <Preview className="block space-y-3">
      {failed && (
        <ContextualError
          message={t("couldNotMoveQueueTeam")}
          error={UNAVAILABLE}
          retrying={retrying}
          onRetry={() => retry(() => setFailed(false))}
          onDismiss={() => setFailed(false)}
        />
      )}
      <TeamRows />
      <Button variant="outline" disabled={failed} onClick={() => setFailed(true)}>
        {t("designSystemReset")}
      </Button>
    </Preview>
  );
}

function ContextualErrorVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-4">
      <MatrixRow label="message">
        <ContextualError message={t("couldNotMoveQueueTeam")} />
      </MatrixRow>
      <MatrixRow label="title, onRetry">
        <ContextualError
          title={t("couldNotSaveRoom")}
          message={t("surfacePreviewFailed")}
          error={UNAVAILABLE}
          onRetry={async () => toast.info(t("surfaceDecisionHelp"))}
        />
      </MatrixRow>
      <MatrixRow label="retrying">
        <ContextualError
          message={t("couldNotMoveQueueTeam")}
          error={UNAVAILABLE}
          retrying
          onRetry={async () => {}}
        />
      </MatrixRow>
    </Preview>
  );
}

function FailedSave({ generic }: { generic?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-3">
      <ContextualError message={t(generic ? "actionFailedGeneric" : "surfacePreviewFailed")} />
      <Input aria-label={t("surfacePreviewName")} defaultValue="Open Campus" />
    </div>
  );
}

export const CONTEXTUAL_ERROR_DOC: ComponentDoc = {
  purpose: "dsDocContextualErrorPurpose",
  usage: "dsDocContextualErrorUsage",
  accessibility: "dsDocContextualErrorA11y",
  position: MESSAGE_PLACE,
  playground: (values) => (
    <ContextualError
      title={String(values.title)}
      message={values.message}
      error={UNAVAILABLE}
      retrying={values.retrying === true}
      onRetry={async () => {}}
    />
  ),
  preview: <MoveTeam />,
  variants: <ContextualErrorVariants />,
  props: [
    {
      ...requiredProp("message", "ReactNode", "dsPropContextualErrorMessage"),
      sample: "surfacePreviewFailed",
    },
    {
      name: "title",
      type: "string",
      description: "dsPropContextualErrorTitle",
      sample: "couldNotSaveRoom",
    },
    prop("error", "unknown", "dsPropRetryError"),
    prop("onRetry", "() => Promise<unknown>", "dsPropContextualErrorRetry"),
    booleanProp("retrying", "dsPropContextualErrorRetrying"),
    prop("onDismiss", "() => void", "dsPropContextualErrorDismiss"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocContextualErrorDo1", demo: <FailedSave /> },
      dont: { text: "dsDocContextualErrorDont1", demo: <FailedSave generic /> },
    },
    MESSAGE_ACTION_RULE,
    RETRY_RULE,
  ],
  related: ["messages", "load-failure", "alert", "stale-data-notice", "toast"],
};

function RecoveringList() {
  const { t } = useLocale();
  const [failed, setFailed] = useState(true);
  const [loading, load] = useDemoRequest();
  if (loading)
    return (
      <Preview className="block">
        <SkeletonRegion>
          <SkeletonRows rows={TEAM.length} framed />
        </SkeletonRegion>
      </Preview>
    );
  return (
    <Preview className="block space-y-3">
      {failed ? (
        <LoadFailure
          title={t("couldNotLoadDirectory")}
          error={UNAVAILABLE}
          onRetry={() => load(() => setFailed(false))}
        />
      ) : (
        <>
          <TeamRows />
          <Button variant="outline" onClick={() => setFailed(true)}>
            {t("designSystemReset")}
          </Button>
        </>
      )}
    </Preview>
  );
}

function LoadFailureVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="ApiError 403">
        <LoadFailure
          title={t("couldNotLoadDirectory")}
          error={FORBIDDEN}
          onRetry={async () => {}}
        />
      </MatrixRow>
      <MatrixRow label="title">
        <LoadFailure title={t("couldNotLoadDirectory")} />
      </MatrixRow>
    </Preview>
  );
}

function FailedList({ hidden }: { hidden?: boolean }) {
  const { t } = useLocale();
  return hidden ? (
    <EmptyState inline art="contacts" title={t("designSystemSampleEmpty")} />
  ) : (
    <LoadFailure title={t("couldNotLoadDirectory")} error={UNAVAILABLE} />
  );
}

export const LOAD_FAILURE_DOC: ComponentDoc = {
  purpose: "dsDocLoadFailurePurpose",
  usage: "dsDocLoadFailureUsage",
  accessibility: "dsDocLoadFailureA11y",
  preview: <RecoveringList />,
  variants: <LoadFailureVariants />,
  props: [
    requiredProp("title", "string", "dsPropLoadFailureTitle"),
    prop("error", "unknown", "dsPropRetryError"),
    prop("onRetry", "() => Promise<unknown>", "dsPropContextualErrorRetry"),
    booleanProp("retrying", "dsPropContextualErrorRetrying"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocLoadFailureDo1", demo: <FailedList /> },
      dont: { text: "dsDocLoadFailureDont1", demo: <FailedList hidden /> },
    },
    RETRY_RULE,
  ],
  related: ["messages", "contextual-error", "empty-state", "skeleton"],
};

const SAVE_STATES = ["unsaved", "saving", "saved", "error"] as const satisfies readonly SaveState[];

function SavingForm() {
  const { t } = useLocale();
  const id = useId();
  const [name, setName] = useState("Open Campus");
  const [fails, setFails] = useState(false);
  const [state, setState] = useState<SaveState>("saved");
  const [pending, save] = useDemoRequest();
  return (
    <Preview>
      <form
        noValidate
        className="w-full max-w-md space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save(() => setState(fails ? "error" : "saved"));
        }}
      >
        <div className="space-y-2">
          <Label htmlFor={`${id}-name`}>{t("surfacePreviewName")}</Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setState("unsaved");
            }}
          />
        </div>
        <Label htmlFor={`${id}-fails`} className="font-normal">
          <Checkbox
            id={`${id}-fails`}
            checked={fails}
            onCheckedChange={(checked) => setFails(checked === true)}
          />
          {t("surfaceSimulateError")}
        </Label>
        <FormActions pending={pending} state={state} disabled={state === "saved"} />
      </form>
    </Preview>
  );
}

function SaveStatusPlayground({ values }: { values: PlaygroundValues }) {
  return <SaveStatus state={values.state as SaveState} showIcon={values.showIcon === true} />;
}

function SaveFooter({ twice }: { twice?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <SaveStatus state="saving" showIcon={twice === true} />
      <SubmitButton pending>{t("saveChanges")}</SubmitButton>
    </div>
  );
}

export const SAVE_STATUS_DOC: ComponentDoc = {
  purpose: "dsDocSaveStatusPurpose",
  usage: "dsDocSaveStatusUsage",
  accessibility: "dsDocSaveStatusA11y",
  playground: (values) => <SaveStatusPlayground values={values} />,
  preview: <SavingForm />,
  states: (
    <Preview className="block space-y-3">
      {(["unsaved", "saving", "error"] as const).map((state) => (
        <MatrixRow key={state} label={state}>
          <SaveStatus state={state} />
          <SaveStatus state={state} showIcon={false} />
        </MatrixRow>
      ))}
    </Preview>
  ),
  props: [
    {
      ...requiredProp("state", union(SAVE_STATES), "dsPropSaveStatusState"),
      values: SAVE_STATES,
    },
    prop("showIcon", "boolean", "dsPropSaveStatusIcon", "true"),
    prop("labelClassName", "string", "dsPropSaveStatusLabelClass"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSaveStatusDo1", demo: <SaveFooter /> },
      dont: { text: "dsDocSaveStatusDont1", demo: <SaveFooter twice /> },
    },
    COUNTDOWN_RULE,
  ],
  related: ["submit-button", "draft-submit-bar", "form", "toast", "spinner"],
};

function UndoableNotice() {
  const { t } = useLocale();
  const [visible, setVisible] = useState(true);
  const [toastOpen, setToastOpen] = useState(false);
  return (
    <Preview className="block space-y-3">
      {visible && (
        <p data-preview-notice className="text-sm">
          {t("surfaceDecisionHelp")}
        </p>
      )}
      <Button
        variant="outline"
        disabled={toastOpen}
        onClick={() => {
          setVisible(false);
          setToastOpen(true);
          toast.success(t("surfacePreviewSaved"), {
            description: t("surfaceDecisionHelp"),
            undo: () => {
              setVisible(true);
              toast.info(t("surfaceUndoNotice"));
            },
            onClose: () => setToastOpen(false),
          });
        }}
      >
        {t("surfaceActionToast")}
      </Button>
    </Preview>
  );
}

function ToastMethods() {
  const { t } = useLocale();
  const methods: [string, string, () => void][] = [
    ["success", t("roomCreated"), () => toast.success(t("roomCreated"))],
    ["info", t("surfaceUndoNotice"), () => toast.info(t("surfaceUndoNotice"))],
    ["warning", t("waitlistFull"), () => toast.warning(t("waitlistFull"))],
    ["error", t("couldNotSaveRoom"), () => toast.error(t("couldNotSaveRoom"))],
    [
      "showErrorToast",
      t("couldNotLoadDirectory"),
      () => showErrorToast(FORBIDDEN, t("couldNotLoadDirectory")),
    ],
    [
      "promise",
      t("saveStateSaving"),
      () =>
        toast.promise(new Promise((resolve) => setTimeout(resolve, 1500)), {
          loading: { title: t("saveStateSaving") },
          success: { title: t("saved") },
          error: { title: t("couldNotSaveRoom") },
        }),
    ],
    [
      "icon",
      t("confirmed"),
      () => toast.icon(t("confirmed"), { icon: <SealCheckIcon aria-hidden="true" /> }),
    ],
  ];
  return (
    <Preview className="block space-y-3">
      {methods.map(([method, title, show]) => (
        <MatrixRow key={method} label={method}>
          <Button variant="outline" onClick={show}>
            {title}
          </Button>
        </MatrixRow>
      ))}
    </Preview>
  );
}

function ToastGuideline({ critical }: { critical?: boolean }) {
  const { t } = useLocale();
  return (
    <Button
      variant="outline"
      onClick={() =>
        critical ? toast.error(t("surfacePreviewFailed")) : toast.success(t("roomCreated"))
      }
    >
      {t(critical ? "saveChanges" : "createRoom")}
    </Button>
  );
}

function RetryToast() {
  const { t } = useLocale();
  const wait = () => new Promise((resolve) => setTimeout(resolve, 1500));
  return (
    <Button
      variant="outline"
      onClick={() =>
        showErrorToast(UNAVAILABLE, t("couldNotLoadReviews"), {
          retry: { run: wait, loading: t("loading"), success: t("reviewsLoaded") },
        })
      }
    >
      {t("couldNotLoadReviews")}
    </Button>
  );
}

const TOAST_METHOD = "(message, options?) => string";

export const TOAST_DOC: ComponentDoc = {
  purpose: "dsDocToastPurpose",
  usage: "dsDocToastUsage",
  related: ["messages", "alert", "contextual-error", "alert-modal", "celebration"],
  accessibility: "dsDocToastA11y",
  preview: <UndoableNotice />,
  variants: <ToastMethods />,
  props: [
    prop("toast.success", TOAST_METHOD, "dsPropToastSuccess"),
    prop("toast.info", TOAST_METHOD, "dsPropToastInfo"),
    prop("toast.warning", TOAST_METHOD, "dsPropToastWarning"),
    prop("toast.error", TOAST_METHOD, "dsPropToastError"),
    prop("showErrorToast(…)", "(error, title, options?) => string", "dsPropToastShowError"),
    prop("showErrorToast options.retry", "{ run, loading, success }", "dsPropToastRetry"),
    prop("toast.loading", TOAST_METHOD, "dsPropToastLoading"),
    prop(
      "toast.promise",
      "(promise, { loading, success, error }) => Promise",
      "dsPropToastPromise",
    ),
    prop("toast.action", TOAST_METHOD, "dsPropToastActionMethod"),
    prop("toast.icon", "(message, { icon, … }) => string", "dsPropToastIconMethod"),
    prop("toast.dismiss", "(id: string) => void", "dsPropToastDismiss"),
    prop("toast.clear", "() => void", "dsPropToastClear"),
    prop("options.description", "ReactNode", "dsPropToastOptionsDescription"),
    prop("options.undo", "() => void", "dsPropToastOptionsUndo"),
    prop("options.action", "{ label, onClick }", "dsPropToastOptionsAction"),
    prop("options.onClose", "() => void", "dsPropToastOptionsClose"),
    prop("options.compactTitle", "string", "dsPropToastOptionsCompact"),
    prop("options.duration", "number | null", "dsPropToastOptionsDuration"),
  ],
  guidelines: [
    {
      do: { text: "dsDocToastDo1", demo: <ToastGuideline /> },
      dont: { text: "dsDocToastDont1", demo: <ToastGuideline critical /> },
    },
    {
      rule: "dsRuleToastRetry",
      why: "dsRuleToastRetryWhy",
      do: { text: "dsRuleToastRetryDo", demo: <RetryToast /> },
      dont: { text: "dsRuleToastRetryDont" },
    },
  ],
};
