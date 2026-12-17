"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { useContext } from "react";
import { createPortal } from "react-dom";
import { JourneyDockSlot } from "@/components/onboarding/journey/journey-stage";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

interface DockAction {
  label: string;
  onClick: () => void;
}

type DockPrimary = { label: string; loading?: boolean; disabled?: boolean } & (
  | { onClick: () => void; form?: undefined }
  /** Submits the step's own form, which lives outside the dock. */
  | { form: string; onClick?: undefined }
);

/**
 * A step's only action row: the ways out as quiet links, "Remind me later"
 * always last among them, then Back and the primary action. It renders in the
 * stage's dock, after the content in reading and focus order.
 */
export function JourneyDock({
  primary,
  onBack,
  onLater,
  alternatives = [],
  pending = false,
}: {
  primary: DockPrimary;
  onBack?: () => void;
  onLater?: () => void;
  alternatives?: readonly DockAction[];
  pending?: boolean;
}) {
  const { t } = useLocale();
  const slot = useContext(JourneyDockSlot);
  if (!slot) return null;
  const links = onLater
    ? [...alternatives, { label: t("onboardingLater"), onClick: onLater }]
    : alternatives;
  return createPortal(
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col items-center lg:flex-row">
        {links.map((link) => (
          <Button
            key={link.label}
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={link.onClick}
            className="pointer-coarse:h-(--target-touch)"
          >
            {link.label}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        {onBack && (
          <Button
            type="button"
            size="icon-lg"
            aria-label={t("onboardingBack")}
            disabled={pending}
            onClick={onBack}
          >
            <CaretLeftIcon aria-hidden="true" weight="bold" />
          </Button>
        )}
        <Button
          type={primary.form ? "submit" : "button"}
          form={primary.form}
          size="lg"
          loading={primary.loading}
          disabled={pending || primary.disabled}
          onClick={primary.onClick}
          className="min-w-0 flex-1 text-base lg:min-w-48 lg:flex-none"
        >
          {primary.label}
        </Button>
      </div>
    </div>,
    slot,
  );
}
