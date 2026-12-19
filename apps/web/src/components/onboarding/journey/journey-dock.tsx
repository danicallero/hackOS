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

type DockPrimary = {
  label: string;
  loading?: boolean;
  /** The step cannot be finished yet: the action stays visible but unavailable. */
  disabled?: boolean;
} & (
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
  pending?: boolean;
}

/** What the stage gives its dock, so Back is the same on every step. */
export interface JourneyDockHost {
  slot: HTMLElement | null;
  setTaken: (taken: boolean) => void;
  onBack?: () => void;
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
      pending={actions.pending || host.pending}
    />,
    host.slot,
  );
}

/**
 * Back at the leading edge, the one way forward at the trailing edge, so Back never
 * stands where Continue is expected. Leaving for later lives in the stage's header.
 */
export function DockRow({ primary, secondary, onBack, pending = false }: JourneyDockActions) {
  const { t } = useLocale();
  if (!primary && !secondary && !onBack) return null;
  return (
    <div className="flex items-center gap-2">
      {onBack && (
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          aria-label={t("onboardingBack")}
          disabled={pending}
          onClick={onBack}
          className="shrink-0"
        >
          <CaretLeftIcon aria-hidden="true" weight="bold" />
        </Button>
      )}
      <div className="ml-auto flex min-w-0 flex-1 justify-end gap-2 lg:flex-none">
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
            disabled={primary.disabled}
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
