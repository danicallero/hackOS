"use client";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

export type TrackTimingValues = {
  targetSeconds: number | null;
  preparationSeconds: number;
  target_minutes: string;
  estimated_cycle_minutes: string;
  sample_count: string;
  observed_presentation_minutes: string | null;
  observed_preparation_minutes: string | null;
};

export interface TrackTimingSource {
  get: (challengeId: number) => Promise<TrackTimingValues>;
  update: (
    challengeId: number,
    body: { targetSeconds: number; preparationSeconds: number },
  ) => Promise<unknown>;
}

export const liveTrackTiming: TrackTimingSource = {
  get: (challengeId) => api.get<TrackTimingValues>(`/api/queue/challenges/${challengeId}/timing`),
  update: (challengeId, body) => api.patch(`/api/queue/challenges/${challengeId}/timing`, body),
};

export function TrackTiming({
  challengeId,
  onSaved,
  iconOnly = false,
  source = liveTrackTiming,
}: {
  challengeId: number;
  onSaved?: () => void;
  iconOnly?: boolean;
  /** Where the timing is stored; the judging demo keeps its own (H39). */
  source?: TrackTimingSource;
}) {
  const { t } = useLocale();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [timing, setTiming] = useState<TrackTimingValues | null>(null);
  const [target, setTarget] = useState("");
  const [preparation, setPreparation] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{
    cause: unknown;
    message: string;
    retry: () => Promise<void>;
  } | null>(null);
  const load = useCallback(async () => {
    try {
      const next = await source.get(challengeId);
      setTiming(next);
      setTarget(
        String(next.targetSeconds === null ? Number(next.target_minutes) : next.targetSeconds / 60),
      );
      setPreparation(String(next.preparationSeconds / 60));
      setFailure(null);
    } catch (e) {
      setFailure({
        cause: e,
        message: apiErrorText(e, t, t("couldNotLoadChallenge")),
        retry: load,
      });
    }
  }, [challengeId, source, t]);
  useEffect(() => {
    if (open) void load();
  }, [load, open]);
  async function save() {
    setBusy(true);
    setFailure(null);
    try {
      await source.update(challengeId, {
        targetSeconds: Math.round(Number(target) * 60),
        preparationSeconds: Math.round(Number(preparation) * 60),
      });
      await load();
      onSaved?.();
      setOpen(false);
    } catch (e) {
      setFailure({ cause: e, message: apiErrorText(e, t, t("couldNotSaveProject")), retry: save });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {iconOnly ? (
        <IconButton
          type="button"
          ref={triggerRef}
          label={t("judgingTrackTiming")}
          title={t("judgingTrackTiming")}
          variant="ghost"
          onClick={() => setOpen(true)}
        >
          <PencilSimpleIcon aria-hidden="true" className="size-4" />
        </IconButton>
      ) : (
        <Button type="button" ref={triggerRef} variant="outline" onClick={() => setOpen(true)}>
          {t("judgingTrackTiming")}
        </Button>
      )}
      <SidePanelEditor
        open={open}
        onOpenChange={setOpen}
        size="wide"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
        title={t("judgingTrackTiming")}
        footer={
          <Button
            loading={busy}
            disabled={!timing || !target || Number(target) < 0.5 || Number(preparation) < 0}
            onClick={() => void save()}
          >
            {t("save")}
          </Button>
        }
      >
        <div className="space-y-(--page-section-gap)">
          <section className="space-y-3">
            <div>
              <h3 className="type-label">{t("judgingConfiguredPace")}</h3>
              <p className="text-muted-foreground text-sm text-pretty">
                {t("judgingTimingShared")}
              </p>
            </div>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="type-label" htmlFor="track-target">
                  {t("judgingTargetMinutes")}
                </label>
                <Input
                  id="track-target"
                  type="number"
                  min={0.5}
                  max={120}
                  step={0.5}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="type-label" htmlFor="track-preparation">
                  {t("judgingPreparationMinutes")}
                </label>
                <Input
                  id="track-preparation"
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={preparation}
                  onChange={(e) => setPreparation(e.target.value)}
                />
              </div>
            </div>
          </section>
          {timing && (
            <section className="space-y-3 border-t pt-4">
              <h3 className="type-label">{t("judgingMeasuredPace")}</h3>
              <dl className="grid gap-x-(--page-section-gap) gap-y-3 text-sm sm:grid-cols-2">
                {timing.observed_presentation_minutes !== null && (
                  <div>
                    <dt className="text-muted-foreground">{t("judgingObservedPresentation")}</dt>
                    <dd className="font-medium tabular-nums">
                      {t("judgingMinutes", {
                        minutes: Number(timing.observed_presentation_minutes).toFixed(1),
                      })}
                    </dd>
                  </div>
                )}
                {timing.observed_preparation_minutes !== null && (
                  <div>
                    <dt className="text-muted-foreground">{t("judgingObservedPreparation")}</dt>
                    <dd className="font-medium tabular-nums">
                      {t("judgingMinutes", {
                        minutes: Number(timing.observed_preparation_minutes).toFixed(1),
                      })}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-muted-foreground">{t("judgingCycleEstimate")}</dt>
                  <dd className="font-medium tabular-nums">
                    {t("judgingMinutes", {
                      minutes: Number(timing.estimated_cycle_minutes).toFixed(1),
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("judgingCompletedPresentations")}</dt>
                  <dd className="font-medium tabular-nums">{Number(timing.sample_count)}</dd>
                </div>
              </dl>
              <p className="text-muted-foreground text-sm text-pretty">
                {t("judgingPreparationMeasured")}
              </p>
            </section>
          )}
          {failure && (
            <ContextualError
              message={failure.message}
              error={failure.cause}
              onRetry={() => void failure.retry()}
            />
          )}
        </div>
      </SidePanelEditor>
    </>
  );
}
