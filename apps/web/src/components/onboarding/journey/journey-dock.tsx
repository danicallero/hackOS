"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { createContext, useContext, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { SAVE_SHORTCUT_ATTR } from "@/lib/shortcuts";

interface DockAction {
  label: string;
  onClick: () => void;
}

type DockPrimary = { label: string; loading?: boolean } & (
  | { onClick: () => void; form?: undefined }
  /** Submits the step's own form, which lives outside the dock. */
  | { form: string; onClick?: undefined }
);

export interface JourneyDockActions {
  primary?: DockPrimary;
  /** Beside the primary: another way to answer, not a way out. */
  secondary?: DockAction;
  /** Overrides the journey's Back while a step is inside one of its own parts. */
  onBack?: () => void;
  /** Ways out that only this step has, above "Remind me later". */
  alternatives?: readonly DockAction[];
  pending?: boolean;
}

/** What the stage gives its dock, so Back and "Remind me later" are the same on every step. */
export interface JourneyDockHost {
  slot: HTMLElement | null;
  setTaken: (taken: boolean) => void;
  onBack?: () => void;
  onLater?: () => void;
  pending: boolean;
}

/** Null outside a stage: the actions then render in place. */
export const JourneyDockContext = createContext<JourneyDockHost | null>(null);

/** A step's only action row, shown in the stage's dock after the content in focus order. */
export function JourneyDock(actions: JourneyDockActions) {
  const host = useContext(JourneyDockContext);
  const setTaken = host?.setTaken;
  useLayoutEffect(() => {
    if (!setTaken) return;
    setTaken(true);
    return () => setTaken(false);
  }, [setTaken]);
  if (!host) return <DockRow {...actions} />;
  if (!host.slot) return null;
  return createPortal(
    <DockRow
      {...actions}
      onBack={actions.onBack ?? host.onBack}
      onLater={host.onLater}
      pending={actions.pending || host.pending}
    />,
    host.slot,
  );
}

export function DockRow({
  primary,
  secondary,
  onBack,
  onLater,
  alternatives = [],
  pending = false,
}: JourneyDockActions & { onLater?: () => void }) {
  const { t } = useLocale();
  const links = onLater
    ? [...alternatives, { label: t("onboardingLater"), onClick: onLater }]
    : alternatives;
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col items-center lg:-ml-5 lg:flex-row">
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
            variant="outline"
            size="icon-lg"
            aria-label={t("onboardingBack")}
            disabled={pending}
            onClick={onBack}
          >
            <CaretLeftIcon aria-hidden="true" weight="bold" />
          </Button>
        )}
        {secondary && (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            disabled={pending}
            onClick={secondary.onClick}
          >
            {secondary.label}
          </Button>
        )}
        {primary && (
          <Button
            key={primary.form ? "submit" : primary.label}
            type={primary.form ? "submit" : "button"}
            form={primary.form}
            size="lg"
            loading={primary.loading || pending}
            onClick={primary.onClick}
            {...(primary.form ? { [SAVE_SHORTCUT_ATTR]: pending ? "saving" : "unsaved" } : {})}
            className="min-w-0 flex-1 text-base lg:min-w-48 lg:flex-none"
          >
            {primary.label}
          </Button>
        )}
      </div>
    </div>
  );
}
