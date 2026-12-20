"use client";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { IconButton } from "@/components/common/icon-button";
import { PageSection } from "@/components/common/page-section";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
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
  /** A pencil beside the value it edits instead of a labeled button. */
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
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const next = await source.get(challengeId);
      setTiming(next);
      setTarget(
        String(next.targetSeconds === null ? Number(next.target_minutes) : next.targetSeconds / 60),
      );
      setPreparation(String(next.preparationSeconds / 60));
      setError(null);
    } catch (e) {
      setError(apiErrorText(e, t, t("couldNotLoadChallenge")));
    }
  }, [challengeId, source, t]);
  useEffect(() => {
    if (open) void load();
  }, [load, open]);
  return (
    <>
      {iconOnly ? (
        <IconButton
          type="button"
          ref={triggerRef}
          label={t("judgingTrackTiming")}
          title={t("judgingTrackTiming")}
          variant="ghost"
          size="icon-sm"
          onClick={() => setOpen(true)}
        >
          <PencilSimpleIcon aria-hidden="true" className="size-4" />
        </IconButton>
      ) : (
        <Button
          type="button"
          ref={triggerRef}
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
        >
          {t("judgingTrackTiming")}
        </Button>
      )}
      <SidePanelEditor
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
        title={t("judgingTrackTiming")}
        footer={
          <Button
            loading={busy}
            disabled={!timing || !target || Number(target) < 0.5 || Number(preparation) < 0}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await source.update(challengeId, {
                  targetSeconds: Math.round(Number(target) * 60),
                  preparationSeconds: Math.round(Number(preparation) * 60),
                });
                await load();
                onSaved?.();
                setOpen(false);
              } catch (e) {
                setError(apiErrorText(e, t, t("couldNotSaveProject")));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("save")}
          </Button>
        }
      >
        <div className="space-y-6">
          <p className="text-sm text-pretty">{t("judgingTimingShared")}</p>
          <PageSection title={t("judgingTimingGoal")}>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <div className="row-span-2 grid grid-rows-subgrid gap-2">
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
              <div className="row-span-2 grid grid-rows-subgrid gap-2">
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
          </PageSection>
          {timing && (
            <PageSection title={t("judgingTimingObserved")}>
              <dl className="grid items-start gap-4 sm:grid-cols-2 tabular-nums">
                <div className="space-y-1">
                  <dt className="type-meta">{t("judgingPresentationAverage")}</dt>
                  <dd className="text-sm font-medium">
                    {timing.observed_presentation_minutes === null
                      ? "—"
                      : t("judgingMinutes", {
                          minutes: Number(timing.observed_presentation_minutes).toFixed(1),
                        })}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="type-meta">{t("judgingPreparationAverage")}</dt>
                  <dd className="text-sm font-medium">
                    {timing.observed_preparation_minutes === null
                      ? "—"
                      : t("judgingMinutes", {
                          minutes: Number(timing.observed_preparation_minutes).toFixed(1),
                        })}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="type-meta">{t("judgingCycleEstimate")}</dt>
                  <dd className="text-sm font-medium">
                    {t("judgingMinutes", {
                      minutes: Number(timing.estimated_cycle_minutes).toFixed(1),
                    })}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="type-meta">{t("judgingCompletedPresentations")}</dt>
                  <dd className="text-sm font-medium">{Number(timing.sample_count)}</dd>
                </div>
              </dl>
              <p className="pt-3 text-sm text-muted-foreground text-pretty">
                {t("judgingPreparationMeasured")}
              </p>
            </PageSection>
          )}
          {error && <ContextualError message={error} onRetry={load} />}
        </div>
      </SidePanelEditor>
    </>
  );
}
