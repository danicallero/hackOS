"use client";

import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import type { ComponentProps, ReactNode } from "react";
import { useId, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { Modal } from "@/components/common/modal";
import { Property, PropertyList } from "@/components/common/property-list";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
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
import { EDITOR_SIZES, MODAL_SIZES } from "./doc-props";

export function RenameModal() {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(t("designSystemSampleRoom"));
  return (
    <Modal
      size="sm"
      open={open}
      onOpenChange={setOpen}
      title={t("designSystemSampleRename")}
      trigger={<Button variant="outline">{t("designSystemSampleRename")}</Button>}
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          <SubmitButton form={id}>{t("save")}</SubmitButton>
        </>
      }
    >
      <form
        id={id}
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          setName(String(new FormData(event.currentTarget).get("name")));
          setOpen(false);
        }}
      >
        <Label htmlFor={`${id}-name`}>{t("name")}</Label>
        <Input id={`${id}-name`} name="name" defaultValue={name} required />
      </form>
    </Modal>
  );
}

export function ModalSizes() {
  const { t } = useLocale();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ActionGroup>
      {MODAL_SIZES.map((size) => (
        <Modal
          key={size}
          size={size}
          open={open === size}
          onOpenChange={(next) => setOpen(next ? size : null)}
          title={size}
          trigger={<Button variant="outline">{size}</Button>}
          footer={<Button onClick={() => setOpen(null)}>{t("close")}</Button>}
        />
      ))}
    </ActionGroup>
  );
}

type ConfirmProps = Partial<ComponentProps<typeof AlertModal>>;

export function DeleteConfirmation({ label, ...props }: ConfirmProps & { label: string }) {
  const { t } = useLocale();
  return (
    <AlertModal
      title={t("designSystemSampleDeleteTitle")}
      description={t("designSystemSampleDeleteBody")}
      trigger={<Button variant="outline">{label}</Button>}
      cancelLabel={t("cancel")}
      confirmLabel={t("designSystemSampleDeleteConfirm")}
      destructive
      autoClose
      onConfirm={() => toast.success(t("designSystemSampleDeleted"))}
      {...props}
    />
  );
}

export function SendConfirmation() {
  const { t } = useLocale();
  return (
    <AlertModal
      title={t("designSystemSampleSendTitle")}
      description={t("designSystemSampleSendBody")}
      trigger={<Button variant="outline">{t("designSystemSampleSendConfirm")}</Button>}
      cancelLabel={t("cancel")}
      confirmLabel={t("designSystemSampleSendConfirm")}
      autoClose
      onConfirm={() => toast.success(t("designSystemSampleSent"))}
    />
  );
}

export function PendingConfirmation() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <DeleteConfirmation
      label="pending"
      open={open}
      onOpenChange={setOpen}
      autoClose={false}
      pending={pending}
      onConfirm={() => {
        setPending(true);
        window.setTimeout(() => {
          setPending(false);
          setOpen(false);
          toast.success(t("designSystemSampleDeleted"));
        }, 1500);
      }}
    />
  );
}

export function TypedConfirmation() {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  return (
    <DeleteConfirmation
      label="confirmDisabled"
      open={open}
      confirmDisabled={typed.trim() !== "North room"}
      onOpenChange={(next) => {
        setTyped("");
        setOpen(next);
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={id}>{t("designSystemSampleTypeName")}</Label>
        <Input id={id} value={typed} onChange={(event) => setTyped(event.target.value)} />
      </div>
    </DeleteConfirmation>
  );
}

type PanelProps = ComponentProps<typeof SidePanelEditor>;

export function EditorPreview({
  open,
  onOpenChange,
  title,
  above,
  onSave,
  children,
  ...panel
}: Omit<PanelProps, "onOpenChange" | "footer" | "trigger" | "title" | "children"> & {
  title?: string;
  children?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSave?: (data: FormData) => void;
  above?: ReactNode;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [state, setState] = useState<SaveState>("saved");
  async function changeOpen(next: boolean) {
    if (state === "saving") return;
    if (!next && !(await confirmDiscardUnsavedChanges(state === "unsaved"))) return;
    setState("saved");
    onOpenChange(next);
  }
  return (
    <SidePanelEditor
      {...panel}
      open={open}
      onOpenChange={changeOpen}
      title={title ?? t("editProject")}
      footer={
        <>
          <Button variant="outline" disabled={state === "saving"} onClick={() => changeOpen(false)}>
            {t("cancel")}
          </Button>
          <SubmitButton form={formId} pending={state === "saving"}>
            {t("saveChanges")}
          </SubmitButton>
        </>
      }
    >
      {above}
      <form
        id={formId}
        className="space-y-4"
        onChange={() => setState("unsaved")}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setState("saving");
          window.setTimeout(() => {
            setState("saved");
            onSave?.(data);
            onOpenChange(false);
            toast.success(t("surfacePreviewSaved"));
          }, 650);
        }}
      >
        {children ?? <ProjectFields />}
      </form>
    </SidePanelEditor>
  );
}

function ProjectFields() {
  const { t } = useLocale();
  return (
    <>
      <EditorField label="surfacePreviewName" value="Open Campus" />
      <EditorField label="surfacePreviewDescription" value={t("surfaceProjectSummary")} multiline />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <EditorField
          label="surfaceRepository"
          value="https://github.com/example/open-campus"
          type="url"
        />
        <EditorField label="surfaceDemo" value="https://open-campus.example.com" type="url" />
      </div>
      <EditorField label="notesLabel" multiline />
    </>
  );
}

export function EditorField({
  label,
  value = "",
  type = "text",
  multiline = false,
  name,
  required,
}: {
  label: MessageKey;
  value?: string;
  name?: string;
  required?: boolean;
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
        <Input id={id} name={name} type={type} defaultValue={value} required={required} />
      )}
    </div>
  );
}

const EDITOR_PIXELS = { default: 512, wide: 672, expanded: 896 } as const;

export function EditorTrigger() {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<(typeof EDITOR_SIZES)[number]>("default");
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("editProject")}
      </Button>
      <EditorPreview
        open={open}
        onOpenChange={setOpen}
        size={size}
        above={
          <div className="mb-6 space-y-2">
            <Label htmlFor={id}>{t("surfaceEditorWidth")}</Label>
            <Select value={size} onValueChange={(value) => setSize(value as typeof size)}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EDITOR_SIZES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {EDITOR_PIXELS[option]} px
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
    </>
  );
}

export function EditorVariants() {
  const { t } = useLocale();
  const [open, setOpen] = useState<"openHeader" | "back" | "fitContent" | null>(null);
  const [subview, setSubview] = useState(false);
  const panel = (id: typeof open) => ({
    open: open === id,
    onOpenChange: (next: boolean) => {
      setOpen(next ? id : null);
      setSubview(false);
    },
  });
  return (
    <ActionGroup>
      {(["openHeader", "back", "fitContent"] as const).map((id) => (
        <Button key={id} variant="outline" onClick={() => setOpen(id)}>
          {id}
        </Button>
      ))}
      <SidePanelEditor
        {...panel("openHeader")}
        openHeader
        icon={UsersIcon}
        title={t("designSystemSampleTeam")}
      >
        <PropertyList title={t("designSystemSampleProperties")} fold={false}>
          <Property label={t("name")}>Open Campus</Property>
          <Property label={t("designSystemSampleTeam")}>Ada Lovelace, Grace Hopper</Property>
        </PropertyList>
      </SidePanelEditor>
      <SidePanelEditor
        {...panel("back")}
        title={subview ? t("notesLabel") : t("editProject")}
        back={subview ? { onClick: () => setSubview(false), label: t("editProject") } : undefined}
      >
        {subview ? (
          <Textarea aria-label={t("notesLabel")} rows={6} />
        ) : (
          <Button variant="outline" onClick={() => setSubview(true)}>
            {t("notesLabel")}
          </Button>
        )}
      </SidePanelEditor>
      <SidePanelEditor {...panel("fitContent")} fitContent title={t("designSystemSampleRename")}>
        <EditorField label="name" value={t("designSystemSampleRoom")} />
      </SidePanelEditor>
    </ActionGroup>
  );
}
