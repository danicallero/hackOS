"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { type ComponentProps, useEffect, useId, useRef, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { CountChip } from "@/components/common/count-chip";
import { EMPTY_ART_KINDS, EmptyArt } from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { FormActions } from "@/components/common/form-actions";
import { FieldRow, FormRowsVariant, SwitchRow } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { PageSection } from "@/components/common/page-section";
import { SaveStatus } from "@/components/common/save-status";
import { SegmentedControl } from "@/components/common/segmented-control";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { toast } from "@/lib/toast";

const VARIANTS = [
  ["default", "designSystemPrimary"],
  ["secondary", "designSystemSecondary"],
  ["outline", "designSystemOutline"],
  ["ghost", "designSystemGhost"],
  ["destructive", "designSystemDestructive"],
  ["link", "designSystemLink"],
] as const satisfies readonly (readonly [
  NonNullable<ComponentProps<typeof Button>["variant"]>,
  MessageKey,
])[];

const STATES = [
  ["default", "designSystemDefaultState"],
  ["hover", "designSystemHoverState"],
  ["focus", "designSystemFocusState"],
  ["pressed", "designSystemPressedState"],
  ["loading", "loading"],
  ["disabled", "designSystemDisabledState"],
] as const satisfies readonly (readonly [string, MessageKey])[];

/** Every shared control in each of its states, with synthetic, reversible interactions. */
export function ComponentsSpecimen() {
  const { t } = useLocale();
  const [editorOpen, setEditorOpen] = useState(false);
  return (
    <div className="space-y-10">
      <ActionsSection />
      <ControlsSection />
      <StatusSection />
      <StatesSection />
      <PageSection prominent title={t("surfaceOverlays")}>
        <ActionGroup className="pt-3">
          <Button variant="outline" onClick={() => setEditorOpen(true)}>
            {t("surfaceOpenEditor")}
          </Button>
          <DecisionModal />
          <ConfirmationModal />
        </ActionGroup>
      </PageSection>
      <EditorPreview open={editorOpen} onOpenChange={setEditorOpen} />
      <FeedbackSection />
    </div>
  );
}

function ActionsSection() {
  const { t } = useLocale();
  return (
    <PageSection prominent title={t("designSystemActions")}>
      <div className="space-y-6 pt-3">
        {VARIANTS.map(([variant, label]) => (
          <div key={variant} className="space-y-3" data-button-specimen={variant}>
            <h3 className="text-sm font-semibold">{t(label)}</h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {STATES.map(([state, stateLabel]) => (
                <div key={state} className="space-y-2" data-button-state={state}>
                  <p className="type-meta">{t(stateLabel)}</p>
                  {state === "default" ? (
                    <PreviewDialog variant={variant} label={label} />
                  ) : (
                    <Button
                      type="button"
                      variant={variant}
                      data-preview-state={state}
                      loading={state === "loading"}
                      disabled={state === "disabled"}
                    >
                      {t(label)}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="space-y-3" data-button-specimen="icon">
          <h3 className="text-sm font-semibold">{t("designSystemIconButton")}</h3>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {STATES.map(([state, stateLabel]) => (
              <div key={state} className="space-y-2" data-button-state={state}>
                <p className="type-meta">{t(stateLabel)}</p>
                <IconButton
                  label={t("addAction")}
                  variant="outline"
                  data-preview-state={state}
                  loading={state === "loading"}
                  disabled={state === "disabled"}
                >
                  <PlusIcon aria-hidden="true" />
                </IconButton>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-semibold">{t("designSystemTryLoading")}</h3>
          <ActionGroup data-live-actions>
            {VARIANTS.map(([variant, label]) => (
              <LoadingPreview key={variant} variant={variant} label={label} />
            ))}
          </ActionGroup>
        </div>
      </div>
    </PageSection>
  );
}

function ControlsSection() {
  const { t } = useLocale();
  const checkboxId = useId();
  const [representation, setRepresentation] = useState("list");
  const [shown, setShown] = useState(true);
  const [switchState, setSwitchState] = useState<SaveState>("saved");
  return (
    <PageSection prominent title={t("designSystemControls")}>
      <div className="max-w-132 space-y-6 pt-3">
        <Tabs value={representation} onValueChange={setRepresentation}>
          <SegmentedControl aria-label={t("scheduleView")}>
            <TabsTrigger value="list">{t("scheduleList")}</TabsTrigger>
            <TabsTrigger value="calendar">{t("scheduleCalendar")}</TabsTrigger>
          </SegmentedControl>
        </Tabs>
        <FormRowsVariant value="settings">
          <FieldRow id="preview-name" label={t("name")}>
            <Input id="preview-name" defaultValue="Ada Lovelace" className="w-full" />
          </FieldRow>
          <FieldRow id="preview-email" label={t("email")}>
            <Input
              id="preview-email"
              type="email"
              placeholder={t("emailPlaceholder")}
              className="w-full"
            />
          </FieldRow>
          <FieldRow id="preview-role" label={t("colRole")}>
            <Select defaultValue="participant">
              <SelectTrigger id="preview-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="participant">Participant</SelectItem>
                <SelectItem value="mentor">Mentor</SelectItem>
                <SelectItem value="judge">Judge</SelectItem>
              </SelectContent>
            </Select>
          </FieldRow>
          <FieldRow id="preview-notes" label={t("notesLabel")}>
            <Textarea id="preview-notes" className="w-full" />
          </FieldRow>
          <SwitchRow
            id="preview-switch"
            label={t("designSystemSampleSwitch")}
            checked={shown}
            onCheckedChange={(checked) => {
              setShown(checked);
              setSwitchState("saving");
              window.setTimeout(() => setSwitchState("saved"), 400);
            }}
          />
        </FormRowsVariant>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Checkbox id={checkboxId} defaultChecked />
            <Label htmlFor={checkboxId} className="font-normal">
              {t("designSystemSampleCheckbox")}
            </Label>
          </div>
          <SaveStatus state={switchState} />
        </div>
      </div>
    </PageSection>
  );
}

function StatusSection() {
  const { t } = useLocale();
  return (
    <PageSection prominent title={t("designSystemStatus")}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-3">
        <StatusBadge tone="neutral">{t("waiting")}</StatusBadge>
        <StatusBadge tone="brand">{t("saveDraft")}</StatusBadge>
        <StatusBadge tone="success">{t("confirmed")}</StatusBadge>
        <StatusBadge tone="warning">{t("pendingVerification")}</StatusBadge>
        <StatusBadge tone="danger">{t("rejected")}</StatusBadge>
        <StatusBadge tone="info">{t("emailInvitation")}</StatusBadge>
        <span className="flex items-center gap-2 text-sm">
          {t("projects")}
          <CountChip>12</CountChip>
        </span>
      </div>
    </PageSection>
  );
}

function StatesSection() {
  const { t } = useLocale();
  return (
    <PageSection prominent title={t("designSystemStates")}>
      <div className="grid gap-x-10 gap-y-6 pt-3 md:grid-cols-2">
        <EmptyState
          className="pt-0"
          title={t("designSystemSampleEmpty")}
          action={<Button>{t("designSystemSampleInvite")}</Button>}
        />
        <EmptyState
          className="pt-0"
          title={t("noResultsLabel")}
          action={<Button variant="outline">{t("clearFilters")}</Button>}
        />
        <ul
          className="col-span-full grid grid-cols-3 gap-6 sm:grid-cols-5 lg:grid-cols-9"
          aria-hidden="true"
        >
          {EMPTY_ART_KINDS.map((kind) => (
            <li key={kind} className="flex flex-col items-center gap-1 text-xs">
              <EmptyArt kind={kind} className="h-20 w-28" />
              {kind}
            </li>
          ))}
        </ul>
        <div className="space-y-2" aria-hidden="true">
          {Array.from({ length: 3 }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton rows
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
        <ContextualError
          message={t("surfacePreviewFailed")}
          onRetry={() => toast.info(t("surfaceDecisionHelp"))}
        />
      </div>
    </PageSection>
  );
}

function FeedbackSection() {
  const { t } = useLocale();
  const [noticeVisible, setNoticeVisible] = useState(true);
  return (
    <PageSection prominent title={t("surfaceFeedback")}>
      <div className="space-y-(--space-within-section) pt-3">
        <ActionGroup>
          {(["unsaved", "saving", "error"] as const).map((state) => (
            <SaveStatus key={state} state={state} />
          ))}
        </ActionGroup>
        {noticeVisible && (
          <p data-preview-notice className="text-sm">
            {t("surfaceDecisionHelp")}
          </p>
        )}
        <Button
          variant="outline"
          disabled={!noticeVisible}
          onClick={() => {
            setNoticeVisible(false);
            toast.success(t("surfacePreviewSaved"), {
              description: t("surfaceDecisionHelp"),
              action: {
                label: t("undo"),
                onClick: () => {
                  setNoticeVisible(true);
                  toast.info(t("surfaceUndoNotice"));
                },
              },
            });
          }}
        >
          {t("surfaceActionToast")}
        </Button>
      </div>
    </PageSection>
  );
}

function DecisionModal() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <Modal
      size="sm"
      open={open}
      onOpenChange={setOpen}
      title={t("surfaceDecision")}
      trigger={<Button variant="outline">{t("surfaceOpenDecision")}</Button>}
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          <Button onClick={() => setOpen(false)}>{t("close")}</Button>
        </>
      }
    />
  );
}

function ConfirmationModal() {
  const { t } = useLocale();
  return (
    <AlertModal
      title={t("surfaceDecision")}
      description={t("surfaceDecisionHelp")}
      trigger={<Button variant="outline">{t("surfaceOpenConfirmation")}</Button>}
      cancelLabel={t("cancel")}
      confirmLabel={t("surfaceConfirmDecision")}
      autoClose
      onConfirm={() => toast.info(t("surfaceDecisionHelp"))}
    />
  );
}

function PreviewDialog({
  variant,
  label,
}: {
  variant: ComponentProps<typeof Button>["variant"];
  label: MessageKey;
}) {
  const { t } = useLocale();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      title={t("designSystemOverlay")}
      trigger={
        <Button type="button" variant={variant}>
          {t(label)}
        </Button>
      }
      footer={<Button onClick={() => setOpen(false)}>{t("close")}</Button>}
    >
      <div className="space-y-2">
        <Label htmlFor={fieldId}>{t("name")}</Label>
        <Input id={fieldId} defaultValue="Ada Lovelace" />
      </div>
    </Modal>
  );
}

function LoadingPreview({
  variant,
  label,
}: {
  variant: ComponentProps<typeof Button>["variant"];
  label: MessageKey;
}) {
  const { t } = useLocale();
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <Button
      type="button"
      variant={variant}
      loading={loading}
      onClick={() => {
        setLoading(true);
        timer.current = setTimeout(() => setLoading(false), 1500);
      }}
    >
      <ArrowRightIcon aria-hidden="true" />
      {t(label)}
    </Button>
  );
}

/** The `SidePanelEditor` that creates or edits one record from a list, in its three widths. */
export function EditorPreview({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [state, setState] = useState<SaveState>("saved");
  const [size, setSize] = useState<"default" | "wide" | "expanded">("default");
  async function changeOpen(next: boolean) {
    if (state === "saving") return;
    if (!next && !(await confirmDiscardUnsavedChanges(state === "unsaved"))) return;
    setState("saved");
    onOpenChange(next);
  }
  return (
    <SidePanelEditor
      open={open}
      onOpenChange={changeOpen}
      title={t("surfaceOpenEditor")}
      size={size}
      footer={
        <FormActions
          pending={state === "saving"}
          state={state}
          form={formId}
          secondaryActions={
            <Button
              variant="outline"
              disabled={state === "saving"}
              onClick={() => changeOpen(false)}
            >
              {t("cancel")}
            </Button>
          }
        />
      }
    >
      <div className="mb-6 space-y-2">
        <Label htmlFor={`${formId}-size`}>{t("surfaceEditorWidth")}</Label>
        <Select value={size} onValueChange={(value) => setSize(value as typeof size)}>
          <SelectTrigger id={`${formId}-size`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">512 px</SelectItem>
            <SelectItem value="wide">672 px</SelectItem>
            <SelectItem value="expanded">896 px</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <form
        id={formId}
        onChange={() => setState("unsaved")}
        onSubmit={(event) => {
          event.preventDefault();
          setState("saving");
          window.setTimeout(() => {
            setState("saved");
            toast.success(t("surfacePreviewSaved"));
          }, 650);
        }}
      >
        <div className="space-y-4">
          <EditorField label="surfacePreviewName" value="Open Campus" />
          <EditorField
            label="surfacePreviewDescription"
            value={t("surfaceProjectSummary")}
            multiline
          />
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <EditorField
              label="surfaceRepository"
              value="https://github.com/example/open-campus"
              type="url"
            />
            <EditorField label="surfaceDemo" value="https://open-campus.example.com" type="url" />
          </div>
          <EditorField label="notesLabel" multiline />
        </div>
      </form>
    </SidePanelEditor>
  );
}

function EditorField({
  label,
  value = "",
  type = "text",
  multiline = false,
}: {
  label: MessageKey;
  value?: string;
  type?: ComponentProps<typeof Input>["type"];
  multiline?: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{t(label)}</Label>
      {multiline ? (
        <Textarea id={id} defaultValue={value} rows={6} />
      ) : (
        <Input id={id} type={type} defaultValue={value} />
      )}
    </div>
  );
}
