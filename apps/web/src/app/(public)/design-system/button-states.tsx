"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import type { ComponentProps } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { BUTTON_VARIANTS } from "./doc-props";
import { useDemoRequest } from "./use-demo-request";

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

/** Pseudo-states are pinned so they show without interaction. */
export function ButtonStateMatrix() {
  const { t } = useLocale();
  return (
    <div className="space-y-6">
      {BUTTON_VARIANTS.map((variant) => {
        const label = VARIANT_LABEL[variant];
        return (
          <div key={variant} className="space-y-3" data-button-specimen={variant}>
            <h3 className="type-subheading">{t(label)}</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4">
              {STATES.map(([state, stateLabel]) => (
                <div key={state} className="space-y-2" data-button-state={state}>
                  <p className="type-meta">{t(stateLabel)}</p>
                  <Button
                    type="button"
                    variant={variant}
                    data-preview-state={state}
                    loading={state === "loading"}
                    disabled={state === "disabled"}
                  >
                    {t(label)}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div className="space-y-3" data-button-specimen="icon">
        <h3 className="type-subheading">{t("designSystemIconButton")}</h3>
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
        <h3 className="type-subheading">{t("designSystemTryLoading")}</h3>
        <ActionGroup data-live-actions>
          {BUTTON_VARIANTS.map((variant) => (
            <LoadingPreview key={variant} variant={variant} label={VARIANT_LABEL[variant]} />
          ))}
        </ActionGroup>
      </div>
    </div>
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
  const [loading, request] = useDemoRequest();
  return (
    <Button type="button" variant={variant} loading={loading} onClick={() => request()}>
      <ArrowRightIcon aria-hidden="true" />
      {t(label)}
    </Button>
  );
}
