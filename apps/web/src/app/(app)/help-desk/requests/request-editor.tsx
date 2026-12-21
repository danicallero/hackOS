"use client";
import { useId, useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import { useLocale } from "@/lib/i18n";
import type { HelpRequest } from "../model";
import { RequestForm } from "./request-form";

/** H64: creation and editing share one side panel, pending boundary and draft-discard decision. */
export function RequestEditor({
  open,
  onOpenChange,
  onSaved,
  request,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  request?: HelpRequest;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [blocked, setBlocked] = useState(false);
  return (
    <SidePanelEditor
      open={open}
      title={t(request ? "helpDeskEdit" : "helpDeskRequestHelp")}
      onOpenChange={async (next) => {
        if (pending) return;
        if (!next && !(await confirmDiscardUnsavedChanges(dirty))) return;
        onOpenChange(next);
      }}
      footer={
        <>
          {request ? (
            <p className="mr-auto min-w-0 flex-1 text-muted-foreground text-sm text-pretty">
              {t("helpDeskEditConfirm")}
            </p>
          ) : null}
          <SubmitButton form={formId} pending={pending} disabled={blocked || (!!request && !dirty)}>
            {t(request ? "saveChanges" : "helpDeskSend")}
          </SubmitButton>
        </>
      }
    >
      <RequestForm
        id={formId}
        request={request}
        onDirtyChange={setDirty}
        onPendingChange={setPending}
        onBlockedChange={setBlocked}
        onSaved={onSaved}
      />
    </SidePanelEditor>
  );
}
