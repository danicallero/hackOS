"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { type ComponentProps, useEffect, useId, useRef, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { BUTTON_VARIANTS } from "./doc-props";

export const VARIANT_LABEL = {
  default: "designSystemPrimary",
  secondary: "designSystemSecondary",
  outline: "designSystemOutline",
  ghost: "designSystemGhost",
  destructive: "designSystemDestructive",
  link: "designSystemLink",
} as const satisfies Record<(typeof BUTTON_VARIANTS)[number], MessageKey>;

const STATES = [
  ["default", "designSystemDefaultState"],
  ["hover", "designSystemHoverState"],
  ["focus", "designSystemFocusState"],
  ["pressed", "designSystemPressedState"],
  ["loading", "loading"],
  ["disabled", "designSystemDisabledState"],
] as const satisfies readonly (readonly [string, MessageKey])[];

/** Every button variant in each state, with the pseudo-states pinned so a reviewer sees them without interacting. */
export function ButtonStateMatrix() {
  const { t } = useLocale();
  return (
    <div className="space-y-6">
      {BUTTON_VARIANTS.map((variant) => {
        const label = VARIANT_LABEL[variant];
        return (
          <div key={variant} className="space-y-3" data-button-specimen={variant}>
            <h3 className="text-sm font-semibold">{t(label)}</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4">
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
        );
      })}
      <div className="space-y-3" data-button-specimen="icon">
        <h3 className="text-sm font-semibold">{t("designSystemIconButton")}</h3>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4">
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
          {BUTTON_VARIANTS.map((variant) => (
            <LoadingPreview key={variant} variant={variant} label={VARIANT_LABEL[variant]} />
          ))}
        </ActionGroup>
      </div>
    </div>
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
