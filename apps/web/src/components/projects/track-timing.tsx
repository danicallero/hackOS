"use client";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { DialogProperty } from "@/components/common/property-list";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";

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

function inRange(value: string, min: number, max: number) {
  return value !== "" && Number(value) >= min && Number(value) <= max;
}

export function TrackTiming({
  challengeId,
  onSaved,
  properties,
  challengeTitle,
  source = liveTrackTiming,
}: {
  challengeId: number;
  onSaved?: () => void;
  /** Opens from rows of the record's property list instead of a button. */
  properties?: { id: string; label: string; value: string; hint: string }[];
  /** Where several challenges have their button on the same screen. */
  challengeTitle?: string;
  /** Where the timing is stored; the judging demo keeps its own (H39). */
  source?: TrackTimingSource;
}) {
  const { t } = useLocale();
  const triggers = useRef(new Map<string, HTMLButtonElement | null>());
  const opener = useRef("");
  const heading = challengeTitle
    ? t("judgingTrackTimingOf", { challenge: challengeTitle })
    : t("judgingTrackTiming");
  const trigger = (id: string) => ({
    ref: (node: HTMLButtonElement | null) => {
      triggers.current.set(id, node);
    },
    open: () => {
      opener.current = id;
      setOpen(true);
    },
  });
  const [open, setOpen] = useState(false);
  const [timing, setTiming] = useState<TrackTimingValues | null>(null);
  const [target, setTarget] = useState("");
  const [preparation, setPreparation] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const targetInvalid = !inRange(target, 0.5, 120);
  const preparationInvalid = !inRange(preparation, 0, 30);
  const [failure, setFailure] = useState<{
    cause: unknown;
    /** Said on render: a load that depended on `t` would run again on a change of language and drop edits. */
    fallback: MessageKey;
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
        fallback: "couldNotLoadChallenge",
        retry: load,
      });
    }
  }, [challengeId, source]);
  useEffect(() => {
    if (open) void load();
  }, [load, open]);
  async function save() {
    if (targetInvalid || preparationInvalid) {
      setAttempted(true);
      document.getElementById(targetInvalid ? "track-target" : "track-preparation")?.focus();
      return;
    }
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
      setFailure({ cause: e, fallback: "couldNotSaveProject", retry: save });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {properties ? (
        properties.map(({ id, ...property }) => (
          <DialogProperty key={id} {...property} ref={trigger(id).ref} onOpen={trigger(id).open} />
        ))
      ) : (
        <IconButton
          type="button"
          ref={trigger("button").ref}
          label={heading}
          variant="ghost"
          onClick={trigger("button").open}
        >
          <PencilSimpleIcon aria-hidden="true" />
        </IconButton>
      )}
      <SidePanelEditor
        open={open}
        pending={busy}
        onOpenChange={setOpen}
        size="wide"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggers.current.get(opener.current)?.focus();
        }}
        title={heading}
        footer={
          <Button loading={busy} disabled={!timing} onClick={() => void save()}>
            {t("saveTrackTiming")}
          </Button>
        }
      >
        <div className="space-y-(--space-within-section)">
          <section className="space-y-3">
            <div>
              <h3 className="type-label">{t("judgingConfiguredTimes")}</h3>
              <p className="text-muted-foreground text-sm text-pretty">
                {t("judgingTimingShared")}
              </p>
            </div>
            <RowGroup>
              <FieldRow
                id="track-target"
                label={t("presentationTime")}
                required
                error={
                  attempted && targetInvalid
                    ? t("timingRangeError", { min: 0.5, max: 120 })
                    : undefined
                }
              >
                <Input
                  id="track-target"
                  type="number"
                  min={0.5}
                  max={120}
                  step={0.5}
                  value={target}
                  className="w-20"
                  onChange={(e) => setTarget(e.target.value)}
                />
                <span className="type-meta">{t("minutesUnit")}</span>
              </FieldRow>
              <FieldRow
                id="track-preparation"
                label={t("preparationTime")}
                required
                error={
                  attempted && preparationInvalid
                    ? t("timingRangeError", { min: 0, max: 30 })
                    : undefined
                }
              >
                <Input
                  id="track-preparation"
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={preparation}
                  className="w-20"
                  onChange={(e) => setPreparation(e.target.value)}
                />
                <span className="type-meta">{t("minutesUnit")}</span>
              </FieldRow>
            </RowGroup>
          </section>
          {timing && (
            <section className="space-y-3 border-t pt-4">
              <h3 className="type-label">{t("judgingMeasuredTimes")}</h3>
              <dl className="grid gap-x-(--space-within-section) gap-y-3 text-sm sm:grid-cols-2">
                {timing.observed_presentation_minutes !== null && (
                  <div>
                    <dt className="text-muted-foreground">{t("presentationTime")}</dt>
                    <dd className="font-medium tabular-nums">
                      {t("judgingMinutes", {
                        minutes: Number(timing.observed_presentation_minutes).toFixed(1),
                      })}
                    </dd>
                  </div>
                )}
                {timing.observed_preparation_minutes !== null && (
                  <div>
                    <dt className="text-muted-foreground">{t("preparationTime")}</dt>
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
              message={apiErrorText(failure.cause, t, t(failure.fallback))}
              error={failure.cause}
              onRetry={failure.retry}
            />
          )}
        </div>
      </SidePanelEditor>
    </>
  );
}
