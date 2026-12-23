"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { TelevisionSimpleIcon } from "@phosphor-icons/react/dist/csr/TelevisionSimple";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { Lane, LaneSection, LiveBar } from "@/components/common/live-bar";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { LinkIconButton } from "@/components/ui/link-button";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { isLanguage, languageName, useLocale } from "@/lib/i18n";
import { LANGS } from "@/lib/locale";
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
import { useEventSource } from "@/lib/use-event-source";
import { LiveModePreview } from "./live-preview";
import { LiveSettings } from "./live-settings";

function buildModes(
  t: ReturnType<typeof useLocale>["t"],
): Array<{ value: TvControlMode; label: string; detail?: string }> {
  return [
    { value: "live", label: t("modeLive") },
    { value: "rooms", label: t("modeRooms") },
    { value: "schedule", label: t("schedule") },
    { value: "sponsors", label: t("sponsors") },
    { value: "wifi", label: t("modeWifi") },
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
        // Seed the draft only once, so later operator updates do not clobber an edit in progress.
        if (!initializedRef.current) {
          initializedRef.current = true;
          if (isTvControlMode(next.mode)) setMode(next.mode);
          if (next.mode === "live") setLiveConfig(liveConfigFrom(next.payload));
        }
      } catch (err) {
        const message = apiErrorText(err, t, t("couldNotLoadTvMode"));
        // Only a failed first load blocks the region. Read from the ref: depending on `current`
        // would change `load` and re-run its effect.
        if (!initializedRef.current) setLoadError(message);
        else toast.error(message, t("toastTvScreens"));
      }
    },
    [t],
  );

  useEffect(() => {
    if (canControl) void load(false);
  }, [canControl, load]);

  const _isMobile = useIsMobile();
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

  // The payload can drift without the mode changing, so compare both.
  const isDraftUnbroadcast = current
    ? current.mode !== mode ||
      (mode === "live" &&
        JSON.stringify(liveConfig) !== JSON.stringify(liveConfigFrom(current.payload)))
    : false;
  const isManuallySelected = current?.source === "manual";

  const broadcastLabel = current && MODES.find((item) => item.value === current.mode)?.label;

  const showOnTvs = (
    <SubmitButton pending={busy} onClick={requestBroadcast}>
      <TelevisionSimpleIcon aria-hidden="true" />
      {t("showOnTvs")}
    </SubmitButton>
  );

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("tvControl")}
        primaryAction={showOnTvs}
        secondaryActions={
          isManuallySelected && (
            <Button variant="outline" disabled={busy} onClick={() => void resetToRooms()}>
              <ArrowCounterClockwiseIcon aria-hidden="true" />
              {t("resetTvDisplay")}
            </Button>
          )
        }
      />

      <div className="flex flex-col gap-(--page-section-gap)">
        <LiveBar connected={connected} hasConnected={hasConnected}>
          {current && (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-(--page-section-gap) gap-y-1 text-sm">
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

        <div className="grid gap-x-(--page-section-gap) gap-y-(--page-section-gap) lg:grid-cols-[320px_minmax(0,1fr)]">
          <Lane>
            <LaneSection title={t("displayMode")}>
              <RadioGroup
                label={t("displayMode")}
                name="tv-mode"
                value={current === null ? null : mode}
                onValueChange={setMode}
                variant="list"
              >
                {MODES.map((item) => (
                  <RadioOption
                    key={item.value}
                    value={item.value}
                    label={item.label}
                    description={item.detail}
                  />
                ))}
              </RadioGroup>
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
                    {LANGS.map((item) => (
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
            <LaneSection
              title={t("currentBroadcast")}
              action={
                <LinkIconButton
                  variant="ghost"
                  size="icon-xs"
                  label={t("openTvDisplay")}
                  href="/tv"
                  newTab
                >
                  <EyeIcon aria-hidden="true" />
                </LinkIconButton>
              }
            >
              <div className="pt-3">
                {loadError && !current ? (
                  <LoadFailure
                    title={t("couldNotLoadTvMode")}
                    error={loadError}
                    onRetry={() => load()}
                  />
                ) : (
                  <div className="aspect-video w-full overflow-hidden rounded-surface border bg-print-dark">
                    <iframe
                      src="/tv"
                      title={t("liveTvPreview")}
                      className="h-full w-full"
                      sandbox="allow-scripts allow-same-origin"
                    />
                  </div>
                )}
              </div>
            </LaneSection>
            {/* "live" is a placeholder until the stored mode arrives (H72). */}
            {current !== null && mode === "live" && (
              <LaneSection title={t("modeLive")}>
                <div className="grid gap-(--page-section-gap) pt-1 xl:grid-cols-[minmax(0,1fr)_320px]">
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
