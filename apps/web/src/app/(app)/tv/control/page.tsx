"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { Lane, LaneSection, LiveBar } from "@/components/common/live-bar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEventSource } from "@/hooks/use-event-source";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { isLanguage, languageName, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import {
  clearTvMode,
  DEFAULT_LIVE_CONFIG,
  type LiveScreenConfig,
  liveConfigFrom,
  readTvState,
  readTvVenueConfig,
  revalidateTvState,
  revalidateTvVenueConfig,
  setTvLanguage,
  setTvMode,
  TV_CONTROL_MODES,
  type TvControlMode,
  type TvState,
} from "@/lib/tv";
import type { Language } from "@/lib/types";
import { LiveModePreview } from "./live-preview";
import { LiveSettings } from "./live-settings";

function buildModes(
  t: ReturnType<typeof useLocale>["t"],
): Array<{ value: TvControlMode; label: string; detail: string }> {
  return [
    { value: "live", label: t("modeLive"), detail: t("modeLiveDetail") },
    { value: "rooms", label: t("modeRooms"), detail: t("modeRoomsDetail") },
    { value: "schedule", label: t("schedule"), detail: t("modeScheduleDetail") },
    { value: "sponsors", label: t("sponsors"), detail: t("modeSponsorsDetail") },
    { value: "wifi", label: t("modeWifi"), detail: t("modeWifiDetail") },
    { value: "github", label: t("modeGithub"), detail: t("modeGithubDetail") },
    { value: "connections", label: t("modeConnections"), detail: t("modeConnectionsDetail") },
  ];
}

function isTvControlMode(mode: string): mode is TvControlMode {
  return (TV_CONTROL_MODES as readonly string[]).includes(mode);
}

export default function TvControlPage() {
  const { t, language } = useLocale();
  const MODES = useMemo(() => buildModes(t), [t]);
  const canControl = useCan(CAPABILITIES.TV_CONTROL);
  const [current, setCurrent] = useState<TvState | null>(null);
  const [mode, setMode] = useState<TvControlMode>("live");
  const [liveConfig, setLiveConfig] = useState<LiveScreenConfig>(DEFAULT_LIVE_CONFIG);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tvLanguage, setTvLanguageState] = useState<Language | null>(null);
  const [languageBusy, setLanguageBusy] = useState(false);
  const initializedRef = useRef(false);

  const load = useCallback(
    async (fresh = true) => {
      try {
        const [next, venue] = await Promise.all(
          fresh
            ? [revalidateTvState(), revalidateTvVenueConfig()]
            : [readTvState(), readTvVenueConfig()],
        );
        setCurrent(next);
        setTvLanguageState(venue.language);
        setLoadError(null);
        // Only seed the draft from reality on first load — later operator updates
        // must not clobber an in-progress edit.
        if (!initializedRef.current) {
          initializedRef.current = true;
          if (isTvControlMode(next.mode)) setMode(next.mode);
          if (next.mode === "live") setLiveConfig(liveConfigFrom(next.payload));
        }
      } catch (err) {
        const message = apiErrorText(err, t, t("couldNotLoadTvMode"));
        // A background refresh failure (SSE hiccup) still has data on screen and
        // just toasts; only a failed *initial* load blocks the region. Checking
        // the ref (not `current`, which would make `load` itself unstable and
        // re-trigger the effect that calls it) keeps this a one-shot decision.
        if (!initializedRef.current) setLoadError(message);
        else toast.error(message, t("toastTvScreens"));
      }
    },
    [t],
  );

  useEffect(() => {
    if (canControl) void load(false);
  }, [canControl, load]);

  // Authenticated TV stream keeps every operator's control page in sync. The
  // public wall gets the same invalidation through its payload-free mirror.
  const { connected, hasConnected } = useEventSource(domainScope(SSE_TOPICS.TV), {
    events: [EVENTS.TV_MODE_CHANGED, EVENTS.TV_CONFIG_CHANGED],
    onEvent: () => {
      void load();
    },
    enabled: canControl,
  });

  async function changeTvLanguage(next: Language | null) {
    setLanguageBusy(true);
    try {
      const venue = await setTvLanguage(next);
      setTvLanguageState(venue.language);
      toast.success(t("tvLanguageUpdated"), { compactTitle: t("toastTvLanguage") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateTvLanguage")), t("toastTvLanguage"));
    } finally {
      setLanguageBusy(false);
    }
  }

  async function broadcast() {
    const payload = mode === "live" ? liveConfig : null;
    setBusy(true);
    try {
      const next = await setTvMode(mode, payload);
      setCurrent(next);
      toast.success(t("tvDisplaysUpdated"), { compactTitle: t("toastTvContent") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateTvDisplays")), t("toastTvContent"));
    } finally {
      setBusy(false);
    }
  }

  function requestBroadcast() {
    void broadcast();
  }

  async function resetToRooms() {
    setBusy(true);
    try {
      const next = await clearTvMode();
      setCurrent(next);
      if (isTvControlMode(next.mode)) setMode(next.mode);
      toast.success(t("tvDisplayReset"), { compactTitle: t("toastTvReset") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateTvDisplays")), t("toastTvReset"));
    } finally {
      setBusy(false);
    }
  }

  if (!canControl) return <AccessDenied ask={t("tvControlDeniedDesc")} />;

  // A "live" draft can drift from the broadcast payload without the mode
  // itself changing (an operator hides a block, retargets the timer, …) — the
  // comparison has to reach into the payload, not just the mode name, or the
  // page silently looks up to date while an edited draft sits unpublished.
  const isDraftUnbroadcast = current
    ? current.mode !== mode ||
      (mode === "live" &&
        JSON.stringify(liveConfig) !== JSON.stringify(liveConfigFrom(current.payload)))
    : false;
  const isManuallySelected = current?.source === "manual";

  const broadcastLabel = current && MODES.find((item) => item.value === current.mode)?.label;

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("tvControl")}
        primaryAction={
          <SubmitButton pending={busy} onClick={requestBroadcast}>
            {t("showOnTvs")}
          </SubmitButton>
        }
        secondaryActions={
          <>
            <Button variant="outline" asChild>
              <a href="/tv" target="_blank" rel="noreferrer">
                {t("openTvDisplay")}
              </a>
            </Button>
            {isManuallySelected && (
              <Button variant="outline" disabled={busy} onClick={() => void resetToRooms()}>
                {t("resetTvDisplay")}
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-col gap-6">
        <LiveBar className="flex-wrap" connected={connected} hasConnected={hasConnected}>
          {current && (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
              {broadcastLabel && <span className="font-semibold">{broadcastLabel}</span>}
              <span className="text-muted-foreground">
                {t(isManuallySelected ? "sourceManual" : "sourceDefault")}
              </span>
              {current.broadcastAt && isManuallySelected && (
                <span className="text-muted-foreground tabular-nums">
                  {t("lastBroadcastAt", {
                    time: formatEventDate(current.broadcastAt, language, "dateTime"),
                  })}
                </span>
              )}
              {isDraftUnbroadcast && (
                <StatusBadge tone="warning">{t("tvDraftUnbroadcast")}</StatusBadge>
              )}
            </div>
          )}
        </LiveBar>

        <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Lane>
            <LaneSection title={t("displayMode")}>
              <fieldset>
                <legend className="sr-only">{t("displayMode")}</legend>
                <ul className="divide-y divide-border/60">
                  {MODES.map((item) => (
                    <li key={item.value}>
                      <label className="flex min-h-14 cursor-pointer items-start gap-3 py-2.5">
                        <input
                          className="accent-primary mt-1 size-4 shrink-0"
                          type="radio"
                          name="tv-mode"
                          value={item.value}
                          checked={current !== null && mode === item.value}
                          onChange={() => setMode(item.value)}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm leading-5 font-medium">{item.label}</span>
                          <span className="text-muted-foreground block text-meta leading-[1.125rem] text-pretty">
                            {item.detail}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            </LaneSection>
            <LaneSection title={t("tvDisplayLanguage")}>
              <div className="grid gap-2 pt-3">
                <Select
                  value={tvLanguage ?? "default"}
                  disabled={languageBusy}
                  onValueChange={(value) =>
                    void changeTvLanguage(
                      value === "default" ? null : isLanguage(value) ? value : null,
                    )
                  }
                >
                  <SelectTrigger aria-label={t("tvDisplayLanguage")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">{t("tvDisplayLanguageDefault")}</SelectItem>
                    {(["es", "gl", "en"] as const).map((item) => (
                      <SelectItem key={item} value={item}>
                        {languageName(item)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground text-sm text-pretty">
                  {t("tvDisplayLanguageDesc")}
                </p>
              </div>
            </LaneSection>
          </Lane>

          <Lane className="max-lg:order-first">
            <LaneSection title={t("currentBroadcast")}>
              <div className="pt-3">
                {loadError && !current ? (
                  <ContextualError message={loadError} onRetry={() => void load()} />
                ) : (
                  <div className="aspect-video w-full overflow-hidden rounded-surface border bg-print-dark">
                    <iframe
                      src="/tv"
                      title={t("liveTvPreview")}
                      className="h-full w-full"
                      // The public TV page has no interactive controls; this is a read-only mirror.
                      sandbox="allow-scripts allow-same-origin"
                    />
                  </div>
                )}
              </div>
            </LaneSection>
            {/* "live" is only a placeholder until the stored mode arrives, so its settings wait for it (H72). */}
            {current !== null && mode === "live" && (
              <LaneSection title={t("modeLive")}>
                <div className="grid gap-6 pt-1 xl:grid-cols-[minmax(0,1fr)_320px]">
                  <LiveSettings value={liveConfig} onChange={setLiveConfig} />
                  <div className="xl:pt-3">
                    <LiveModePreview config={liveConfig} />
                  </div>
                </div>
              </LaneSection>
            )}
          </Lane>
        </div>
      </div>
    </PageLayout>
  );
}
