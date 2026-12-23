"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { AuthFooter } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { handOverCard } from "@/lib/card-handover";
import { useLocale } from "@/lib/i18n";

/** H1, H10: an account form in short steps. `step` is also the card's `key`, so it hands over. */
export function useFormSteps<S extends string>(steps: readonly [S, ...S[]]) {
  const { t } = useLocale();
  const [index, setIndex] = useState(0);
  const step = steps[index] ?? steps[0];
  const panel = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the focus follows the step.
  useEffect(() => {
    if (moved.current)
      panel.current?.querySelector<HTMLElement>("input:not([readonly]), button")?.focus();
  }, [step]);
  const goTo = (next: number) => {
    moved.current = true;
    handOverCard(() => setIndex(next));
  };
  return {
    step,
    first: index === 0,
    last: index === steps.length - 1,
    next: () => goTo(index + 1),
    back: () => goTo(index - 1),
    restart: () => goTo(0),
    progress: (
      <Progress
        className="h-1"
        value={((index + 1) / steps.length) * 100}
        aria-label={t("stepOfSteps", { current: index + 1, total: steps.length })}
      />
    ),
    /** Hidden, not removed: password managers save the address with the password at the end. */
    panel: (name: S, children: ReactNode) => (
      <div
        key={name}
        ref={step === name ? panel : undefined}
        className="space-y-4"
        hidden={step !== name}
      >
        {children}
      </div>
    ),
  };
}

export function StepBack({ onBack }: { onBack: () => void }) {
  const { t } = useLocale();
  return (
    <AuthFooter className="items-center">
      <Button variant="link" onClick={onBack}>
        {t("back")}
      </Button>
    </AuthFooter>
  );
}
