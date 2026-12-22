"use client";

import type { ComponentProps } from "react";
import { useId, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { FormActions } from "@/components/common/form-actions";
import { InlineConfirm } from "@/components/common/inline-confirm";
import { Modal } from "@/components/common/modal";
import { SaveStatus } from "@/components/common/save-status";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { toast } from "@/lib/toast";

export function DecisionModal() {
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

export function ConfirmationModal() {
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

export function InlineConfirmationDemo() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("surfaceOpenInlineConfirmation")}
      </Button>
    );
  }
  return (
    <InlineConfirm
      className="max-w-md"
      title={t("surfaceDecision")}
      description={t("surfaceDecisionHelp")}
      cancelLabel={t("cancel")}
      confirmLabel={t("surfaceConfirmDecision")}
      onCancel={() => setOpen(false)}
      onConfirm={() => {
        setOpen(false);
        toast.info(t("surfaceDecisionHelp"));
      }}
    />
  );
}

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

export function ToastDemo() {
  const { t } = useLocale();
  const [noticeVisible, setNoticeVisible] = useState(true);
  return (
    <div className="space-y-(--space-within-section)">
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
  );
}

export function EditorTrigger() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("surfaceOpenEditor")}
      </Button>
      <EditorPreview open={open} onOpenChange={setOpen} />
    </>
  );
}
