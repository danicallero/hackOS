"use client";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { useId, useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import type { HelpRequest } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { RequestForm } from "./request-form";

/** H64 */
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
      icon={QuestionIcon}
      open={open}
      pending={pending}
      dirty={dirty}
      title={t(request ? "helpDeskEdit" : "helpDeskRequestHelp")}
      onOpenChange={async (next) => {
        if (!next && !(await confirmDiscardUnsavedChanges(dirty))) return;
        onOpenChange(next);
      }}
      footerNote={request ? t("helpDeskEditConfirm") : undefined}
      footer={
        <SubmitButton form={formId} pending={pending} disabled={blocked || (!!request && !dirty)}>
          {t(request ? "saveChanges" : "helpDeskSend")}
        </SubmitButton>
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
