"use client";

import type { Icon } from "@phosphor-icons/react";
import { DoorIcon } from "@phosphor-icons/react/dist/csr/Door";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useId } from "react";
import { RowGroup, SummaryRow } from "@/components/common/form-rows";
import { InfoHint } from "@/components/common/info-hint";
import { StatusBadge } from "@/components/common/status-badge";
import { RoomStatus } from "@/components/queue/room-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { booleanProp, type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
import { EDITOR_SIZES, MODAL_SIZES, union } from "./doc-props";
import {
  DeleteConfirmation,
  EditorTrigger,
  EditorVariants,
  ModalSizes,
  PendingConfirmation,
  RenameModal,
  SendConfirmation,
} from "./overlay-demos";
import { DrawnDialog, DrawnPanel, DrawnTooltip } from "./overlay-samples";

function ModalSample({
  title = "designSystemSampleRename",
  confirm = "saveChanges",
  fields,
}: {
  title?: MessageKey;
  confirm?: MessageKey;
  fields: readonly MessageKey[];
}) {
  const { t } = useLocale();
  return (
    <DrawnDialog title={t(title)} fields={fields.map((field) => t(field))} confirm={t(confirm)} />
  );
}

function AlertSample({ harmless }: { harmless: boolean }) {
  const { t } = useLocale();
  return harmless ? (
    <DrawnDialog
      title={t("designSystemSampleHarmless")}
      description={t("designSystemSampleHarmlessBody")}
      confirm={t("designSystemSampleCopyLink")}
    />
  ) : (
    <DrawnDialog
      title={t("designSystemSampleDeleteTitle")}
      description={t("designSystemSampleDeleteBody")}
      confirm={t("designSystemSampleDeleteConfirm")}
      destructive
    />
  );
}

function DeleteSample({ reverseActions }: { reverseActions?: boolean }) {
  const { t } = useLocale();
  return (
    <DeleteConfirmation
      label={t("designSystemSampleDeleteConfirm")}
      reverseActions={reverseActions}
    />
  );
}

export const MODAL_DOC: ComponentDoc = {
  purpose: "dsDocModalPurpose",
  usage: "dsDocModalUsage",
  related: ["alert-modal", "side-panel-editor", "popover"],
  accessibility: "dsDocModalA11y",
  preview: (
    <Preview>
      <RenameModal />
    </Preview>
  ),
  variants: (
    <Preview>
      <ModalSizes />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropTitle"),
    prop("size", union(MODAL_SIZES), "dsPropModalSize", '"md"'),
    prop("open", "boolean", "dsPropOverlayOpen"),
    prop("onOpenChange", "(open: boolean) => void", "dsPropOverlayOnOpenChange"),
    prop("trigger", "ReactNode", "dsPropModalTrigger"),
    prop("children", "ReactNode", "dsPropModalBody"),
    prop("footer", "ReactNode", "dsPropModalFooter"),
    booleanProp("pending", "dsPropOverlayPending"),
    prop("dirty", "boolean", "dsPropOverlayDirty"),
    prop("description", "string", "dsPropModalDescription"),
    prop("icon", "Icon", "dsPropModalIcon"),
    prop("headerActions", "ReactNode", "dsPropModalHeaderActions"),
    prop("headerNavigation", "ReactNode", "dsPropModalHeaderNavigation"),
    prop("floatingContent", "ReactNode", "dsPropModalFloatingContent"),
    prop("floatingFocus", "boolean", "dsPropModalFloatingFocus", "true"),
    prop("onKeyDown", "(event: KeyboardEvent) => void", "dsPropModalKeyDown"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocModalDo1", demo: <ModalSample fields={["name"]} /> },
      dont: {
        text: "dsDocModalDont1",
        demo: <ModalSample fields={["name", "email", "designSystemSampleRole", "notesLabel"]} />,
      },
    },
    {
      rule: "dsRuleModalFooter",
      why: "dsRuleModalFooterWhy",
      do: {
        text: "dsRuleModalFooterDo",
        demo: <ModalSample fields={["name"]} confirm="designSystemSampleRename" />,
      },
      dont: {
        text: "dsRuleModalFooterDont",
        demo: <ModalSample fields={["name"]} confirm="accept" />,
      },
    },
    {
      rule: "dsRuleOverlayTyped",
      why: "dsRuleOverlayTypedWhy",
      do: { text: "dsRuleOverlayTypedDo", demo: <RenameModal /> },
      dont: { text: "dsRuleOverlayTypedDont" },
    },
  ],
};

export const ALERT_MODAL_DOC: ComponentDoc = {
  purpose: "dsDocAlertModalPurpose",
  usage: "dsDocAlertModalUsage",
  related: [
    "messages",
    "button",
    "inline-confirm",
    "merge-dialog",
    "modal",
    "side-panel-editor",
    "toast",
  ],
  accessibility: "dsDocAlertModalA11y",
  preview: (
    <Preview>
      <DeleteSample />
    </Preview>
  ),
  variants: (
    <Preview>
      <MatrixRow label="default">
        <SendConfirmation />
      </MatrixRow>
      <MatrixRow label="destructive">
        <DeleteSample />
      </MatrixRow>
      <MatrixRow label="reverseActions">
        <DeleteSample reverseActions />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview>
      <PendingConfirmation />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropAlertModalTitle"),
    requiredProp("description", "string", "dsPropAlertModalDescription"),
    requiredProp("cancelLabel", "string", "dsPropAlertModalCancelLabel"),
    requiredProp("confirmLabel", "string", "dsPropAlertModalConfirmLabel"),
    requiredProp("onConfirm", "() => void", "dsPropAlertModalOnconfirm"),
    prop("open", "boolean", "dsPropOverlayOpen"),
    prop("onOpenChange", "(open: boolean) => void", "dsPropOverlayOnOpenChange"),
    prop("trigger", "ReactNode", "dsPropAlertModalOpener"),
    prop("children", "ReactNode", "dsPropAlertModalChildren"),
    booleanProp("destructive", "dsPropAlertModalDestructive"),
    booleanProp("warning", "dsPropAlertModalWarning"),
    booleanProp("pending", "dsPropAlertModalPending"),
    booleanProp("autoClose", "dsPropAlertModalAutoClose"),
    booleanProp("reverseActions", "dsPropAlertModalReverseactions"),
    prop("secondaryAction", "ReactNode", "dsPropAlertModalSecondaryAction"),
    booleanProp("busy", "dsPropAlertModalBusy"),
  ],
  guidelines: [
    {
      do: { text: "dsDocAlertModalDo1", demo: <AlertSample harmless={false} /> },
      dont: { text: "dsDocAlertModalDont1", demo: <AlertSample harmless /> },
    },
  ],
};

const PANEL_OPTIONS = [
  ["rooms", "Aula 1.1", DoorIcon],
  ["designSystemSampleTeam", "Ada Lovelace", UsersIcon],
] as const satisfies readonly (readonly [MessageKey, string, Icon])[];

function PanelOptions({ rows = false }: { rows?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  const options = PANEL_OPTIONS.map(([label, value, icon]) => ({
    icon,
    id: `${id}-${label}`,
    label: t(label),
    value,
  }));
  return (
    <DrawnPanel title={t("editProject")} confirm={t("saveChanges")}>
      {rows ? (
        <RowGroup>
          {options.map((option) => (
            <SummaryRow
              key={option.id}
              id={option.id}
              icon={option.icon}
              label={option.label}
              value={option.value}
              onOpen={() => {}}
            />
          ))}
        </RowGroup>
      ) : (
        options.map((option) => (
          <div key={option.id} className="space-y-2">
            <Label htmlFor={option.id}>{option.label}</Label>
            <Input id={option.id} readOnly value={option.value} />
          </div>
        ))
      )}
    </DrawnPanel>
  );
}

function PanelFooter({ cancel }: { cancel?: boolean }) {
  const { t } = useLocale();
  return (
    <DrawnPanel title={t("editProject")} confirm={t("saveChanges")} cancel={cancel}>
      <p className="text-sm">{t("designSystemSampleTeam")}</p>
    </DrawnPanel>
  );
}

function RoomPanel({ ownButton, status }: { ownButton?: boolean; status?: "title" | "box" }) {
  const { t } = useLocale();
  const id = useId();
  const paused = <RoomStatus status="paused" />;
  const fields = [
    ["name", "Aula 1.1"],
    ...(status ? [] : [["designSystemSampleCompany", "Open Campus"] as const]),
  ] as const satisfies readonly (readonly [MessageKey, string])[];
  return (
    <DrawnPanel title="Aula 1.1" state={status === "title" && paused} confirm={t("saveChanges")}>
      {status === "box" && (
        <div className="rounded-control bg-muted/40 px-(--inset-compact) py-2">{paused}</div>
      )}
      {fields.map(([label, value]) => (
        <div key={label} className="space-y-2">
          <Label htmlFor={`${id}-${label}`}>{t(label)}</Label>
          <Input id={`${id}-${label}`} readOnly value={value} />
        </div>
      ))}
      {ownButton && <Button variant="outline">{t("designSystemSampleAssignCompany")}</Button>}
    </DrawnPanel>
  );
}

export const SIDE_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocSidePanelEditorPurpose",
  usage: "dsDocSidePanelEditorUsage",
  related: ["modal", "alert-modal", "sheet"],
  accessibility: "dsDocSidePanelEditorA11y",
  preview: (
    <Preview>
      <EditorTrigger />
    </Preview>
  ),
  variants: (
    <Preview>
      <EditorVariants />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropTitle"),
    requiredProp("children", "ReactNode", "dsPropModalBody"),
    prop("size", union(EDITOR_SIZES), "dsPropSidePanelSize", '"default"'),
    prop("open", "boolean", "dsPropOverlayOpen"),
    prop("onOpenChange", "(open: boolean) => void", "dsPropOverlayOnOpenChange"),
    prop("trigger", "ReactNode", "dsPropSidePanelTriggerOnly"),
    prop("footer", "ReactNode", "dsPropSidePanelFooter"),
    prop("footerNote", "ReactNode", "dsPropSidePanelFooterNote"),
    prop("cancel", "boolean", "dsPropSidePanelCancel", "true"),
    booleanProp("pending", "dsPropOverlayPending"),
    prop("dirty", "boolean", "dsPropOverlayDirty"),
    prop("description", "string", "dsPropSidePanelDescription"),
    prop("icon", "Icon", "dsPropSidePanelIcon"),
    prop("state", "ReactNode", "dsPropSidePanelState"),
    prop("back", "{ onClick; label }", "dsPropSidePanelBack"),
    booleanProp("fitContent", "dsPropSidePanelFitContent"),
    prop("bodyRef", "Ref<HTMLDivElement>", "dsPropSidePanelBodyRef"),
    prop("onCloseAutoFocus", "(event: Event) => void", "dsPropOverlayCloseFocus"),
    prop("onEscapeKeyDown", "(event: KeyboardEvent) => void", "dsPropSidePanelEscape"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocSidePanelEditorDo1",
        demo: (
          <ModalSample title="editProject" fields={["name", "surfaceRepository", "notesLabel"]} />
        ),
      },
      dont: { text: "dsDocSidePanelEditorDont1", demo: <AlertSample harmless={false} /> },
    },
    {
      rule: "dsRuleOverlayTyped",
      why: "dsRuleOverlayTypedWhy",
      do: { text: "dsRuleOverlayTypedDo", demo: <EditorTrigger /> },
      dont: { text: "dsRuleOverlayTypedDont" },
    },
    {
      rule: "dsRulePanelCancel",
      why: "dsRulePanelCancelWhy",
      do: { text: "dsRulePanelCancelDo", demo: <PanelFooter /> },
      dont: { text: "dsRulePanelCancelDont", demo: <PanelFooter cancel={false} /> },
    },
    {
      rule: "dsRulePanelSave",
      why: "dsRulePanelSaveWhy",
      do: { text: "dsRulePanelSaveDo", demo: <RoomPanel /> },
      dont: { text: "dsRulePanelSaveDont", demo: <RoomPanel ownButton /> },
    },
    {
      rule: "dsRulePanelState",
      why: "dsRulePanelStateWhy",
      do: { text: "dsRulePanelStateDo", demo: <RoomPanel status="title" /> },
      dont: { text: "dsRulePanelStateDont", demo: <RoomPanel status="box" /> },
    },
    {
      rule: "dsRulePanelForm",
      why: "dsRulePanelFormWhy",
      do: { text: "dsRulePanelFormDo", demo: <PanelOptions rows /> },
      dont: { text: "dsRulePanelFormDont", demo: <PanelOptions /> },
    },
  ],
};

const TOOLTIP_SIDES = ["top", "right", "bottom", "left"] as const;

function TooltipSides() {
  return TOOLTIP_SIDES.map((side) => (
    <Tooltip key={side}>
      <TooltipTrigger asChild>
        <Button variant="outline">{side}</Button>
      </TooltipTrigger>
      <TooltipContent side={side}>{side}</TooltipContent>
    </Tooltip>
  ));
}

function TruncatedName() {
  const { t } = useLocale();
  return (
    <Tooltip>
      <TooltipTrigger className="max-w-48 truncate rounded-control text-sm">
        {t("designSystemSampleLongName")}
      </TooltipTrigger>
      <TooltipContent>{t("designSystemSampleLongName")}</TooltipContent>
    </Tooltip>
  );
}

function TooltipSample({ instruction }: { instruction: boolean }) {
  const { t } = useLocale();
  return (
    <DrawnTooltip
      target={
        instruction ? (
          <Button variant="outline">{t("saveChanges")}</Button>
        ) : (
          <span className="max-w-48 truncate text-sm">{t("designSystemSampleLongName")}</span>
        )
      }
    >
      {t(instruction ? "designSystemSampleInstruction" : "designSystemSampleLongName")}
    </DrawnTooltip>
  );
}

function ExplainedField({ hoverOnly }: { hoverOnly?: boolean }) {
  const { t } = useLocale();
  const label = t("capabilityStateInherit");
  if (hoverOnly)
    return (
      <Tooltip>
        <TooltipTrigger className="rounded-control text-sm">{label}</TooltipTrigger>
        <TooltipContent className="max-w-72 text-pretty">
          {t("capabilityInheritRule")}
        </TooltipContent>
      </Tooltip>
    );
  return (
    <span className="flex items-center gap-1 text-sm">
      {label}
      <InfoHint label={label}>{t("capabilityInheritRule")}</InfoHint>
    </span>
  );
}

export const TOOLTIP_DOC: ComponentDoc = {
  purpose: "dsDocTooltipPurpose",
  usage: "dsDocTooltipUsage",
  related: ["icon-button", "info-hint", "shortcut-hint", "popover"],
  accessibility: "dsDocTooltipA11y",
  preview: (
    <Preview>
      <TruncatedName />
    </Preview>
  ),
  variants: (
    <Preview>
      <TooltipSides />
    </Preview>
  ),
  props: [
    prop("open", "boolean", "dsPropOverlayOpen"),
    prop("onOpenChange", "(open: boolean) => void", "dsPropOverlayOnOpenChange"),
    prop("TooltipTrigger asChild", "boolean", "dsPropTooltipTooltiptriggerAschild", "false"),
    prop(
      "TooltipContent side",
      '"top" | "right" | "bottom" | "left"',
      "dsPropTooltipTooltipcontentSide",
      '"top"',
    ),
    prop("TooltipContent sideOffset", "number", "dsPropPopoverOffset", "4"),
    prop("TooltipProvider delayDuration", "number", "dsPropTooltipDelayduration", "500"),
  ],
  guidelines: [
    {
      do: { text: "dsDocTooltipDo1", demo: <TooltipSample instruction={false} /> },
      dont: { text: "dsDocTooltipDont1", demo: <TooltipSample instruction /> },
    },
    {
      rule: "dsRuleTooltipTap",
      why: "dsRuleTooltipTapWhy",
      do: {
        text: "dsRuleTooltipTapDo",
        demo: <ExplainedField />,
      },
      dont: { text: "dsRuleTooltipTapDont", demo: <ExplainedField hoverOnly /> },
    },
  ],
};
