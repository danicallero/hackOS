"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import {
  WALLET_ARTWORK_DIMENSIONS,
  WALLET_ARTWORK_SLOTS,
  type WalletAlert,
  type WalletArtworkScale,
  type WalletArtworkSlot,
  type WalletSettings,
} from "@hackos/shared/wallet-settings";
import Image from "next/image";
import { useCallback, useEffect, useEffectEvent, useId, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { i18nOverLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { Disclosure } from "@/components/common/disclosure-button";
import { SwitchRow } from "@/components/common/form-rows";
import { LoadFailure } from "@/components/common/load-failure";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { PageSection } from "@/components/common/page-section";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { TranslateButton } from "@/components/common/translation-review";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api, apiUpload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import { invalidateServerState, revalidateServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";
import { ApplePassOptions, GooglePassOptions } from "./wallet-guided-options";

const assetLabels: Record<WalletArtworkSlot, MessageKey> = {
  appleIcon: "walletAppleIcon",
  appleLogo: "walletAppleLogo",
  appleStrip: "walletAppleStrip",
  appleBackground: "walletAppleBackground",
  appleThumbnail: "walletAppleThumbnail",
  appleFooter: "walletAppleFooter",
  googleLogo: "walletGoogleLogo",
  googleWideLogo: "walletGoogleWideLogo",
  googleHero: "walletGoogleHero",
  googleDetail: "walletGoogleDetail",
};
const artworkSections: { platform: "apple" | "google"; title: MessageKey; help: MessageKey }[] = [
  { platform: "apple", title: "walletAppleArtworkTitle", help: "walletArtworkAppleHelp" },
  { platform: "google", title: "walletGoogleArtworkTitle", help: "walletArtworkHelp" },
];
interface Operation {
  id: string;
  total: number;
  queued: number;
  sent: number;
  failed: number;
  skipped: number;
}
const BLANK_ALERT = { title: EMPTY_I18N, body: EMPTY_I18N };
const alertByLanguage = ({ title, body }: typeof BLANK_ALERT): WalletAlert => ({
  es: { title: title.es, body: body.es },
  gl: { title: title.gl, body: body.gl },
  en: { title: title.en, body: body.en },
});
const OPTION_KEYS = ["appleOptions", "googleClassOptions", "googleObjectOptions"] as const;
type OptionKey = (typeof OPTION_KEYS)[number];
const optionsToText = (settings: WalletSettings): Record<OptionKey, string> => ({
  appleOptions: JSON.stringify(settings.appleOptions, null, 2),
  googleClassOptions: JSON.stringify(settings.googleClassOptions, null, 2),
  googleObjectOptions: JSON.stringify(settings.googleObjectOptions, null, 2),
});
function parsedOptions(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function ArtworkSlotEditor({
  slot,
  settings,
  busy,
  onUpload,
  onReset,
}: {
  slot: WalletArtworkSlot;
  settings: WalletSettings;
  busy: boolean;
  onUpload: (
    slot: WalletArtworkSlot,
    files: Partial<Record<WalletArtworkScale, File>>,
  ) => Promise<boolean>;
  onReset: (slot: WalletArtworkSlot) => Promise<void>;
}) {
  const { t } = useLocale();
  const id = useId();
  const [selected, setSelected] = useState<Partial<Record<WalletArtworkScale, File>>>({});
  const [revision, setRevision] = useState(0);
  const custom = settings.artwork[slot];
  const preview = custom ?? settings.artworkDefaults?.[slot];
  const isApple = slot.startsWith("apple");
  const scales: WalletArtworkScale[] = isApple ? [1, 2, 3] : [1];
  const dimensions = WALLET_ARTWORK_DIMENSIONS[slot];
  async function apply() {
    if (!Object.keys(selected).length) return;
    if (await onUpload(slot, selected)) {
      setSelected({});
      setRevision((value) => value + 1);
    }
  }
  return (
    <div className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="type-label">{t(assetLabels[slot])}</p>
        <p className="type-meta">
          {custom
            ? t("walletArtworkCustom")
            : preview
              ? t(isApple ? "walletArtworkBundled" : "walletArtworkEnvironment")
              : t("walletArtworkMissing")}
        </p>
      </div>
      {preview && (
        <div className="flex flex-wrap gap-4">
          {scales.map((scale) => {
            const url = preview.variants?.[scale] ?? (scale === 1 ? preview.url : undefined);
            return url ? (
              <figure key={scale} className="space-y-1">
                <Image
                  unoptimized
                  width={dimensions.width * scale}
                  height={dimensions.height * scale}
                  src={url}
                  alt={`${t(assetLabels[slot])} ${scale}×`}
                  className="h-16 max-w-40 rounded-control border object-contain"
                />
                <figcaption className="type-meta">{scale}×</figcaption>
              </figure>
            ) : null;
          })}
        </div>
      )}
      <div className={isApple ? "grid items-start gap-3 sm:grid-cols-3" : "space-y-2"}>
        {scales.map((scale) => (
          <div key={`${revision}-${scale}`} className="min-w-0 space-y-(--space-related)">
            <Label htmlFor={`${id}-${scale}`}>
              {t("walletArtworkScale", {
                scale,
                width: dimensions.width * scale,
                height: dimensions.height * scale,
              })}
            </Label>
            <Input
              id={`${id}-${scale}`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (isApple) setSelected((value) => ({ ...value, [scale]: file }));
                else void onUpload(slot, { 1: file });
              }}
            />
          </div>
        ))}
      </div>
      {isApple && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || !Object.keys(selected).length}
            onClick={() => void apply()}
          >
            {t("walletApplyArtwork")}
          </Button>
          <p className="self-center type-meta">{t("walletArtworkScaleMissing")}</p>
        </div>
      )}
      {custom && (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void onReset(slot)}>
          {t("walletResetArtwork")}
        </Button>
      )}
    </div>
  );
}

type WalletTextSetting =
  | "websiteUrl"
  | "scheduleUrl"
  | "foregroundColor"
  | "labelColor"
  | "androidPackageName"
  | "androidStoreUrl";

const isHttps = (value: string) => /^https:\/\//i.test(value) && URL.canParse(value);

/** The API's own rules for these texts (wallet-admin.routes.ts). */
const ALERT_BODY_MAX = 500;
const WALLET_RULES = {
  websiteUrl: isHttps,
  scheduleUrl: (value: string) =>
    /^https:/i.test(value)
      ? isHttps(value)
      : /^(?!(?:javascript|data|file):)[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(value),
  androidPackageName: (value: string) => /^[a-z]\w*(?:\.[a-z]\w*)+$/i.test(value),
  androidStoreUrl: isHttps,
} satisfies Partial<Record<WalletTextSetting, (value: string) => boolean>>;

const WALLET_PROBLEM: Record<WalletTextSetting, MessageKey> = {
  websiteUrl: "walletHttpsUrlInvalid",
  scheduleUrl: "walletAppUrlInvalid",
  androidPackageName: "walletPackageInvalid",
  androidStoreUrl: "walletHttpsUrlInvalid",
  foregroundColor: "fieldRequired",
  labelColor: "fieldRequired",
};

const invalidSettings = (settings: WalletSettings) =>
  (Object.keys(WALLET_RULES) as (keyof typeof WALLET_RULES)[]).filter(
    (key) => !WALLET_RULES[key](settings[key]),
  );

function WalletSettingInputs({
  idPrefix,
  fields,
  settings,
  onChange,
  type,
  invalid,
}: {
  idPrefix: string;
  fields: readonly (readonly [WalletTextSetting, MessageKey])[];
  settings: WalletSettings;
  onChange: (settings: WalletSettings) => void;
  type?: "color";
  invalid: readonly WalletTextSetting[];
}) {
  const { t } = useLocale();
  return fields.map(([key, label]) => (
    <div key={key} className="space-y-2">
      <Label htmlFor={`${idPrefix}-${key}`} required>
        {t(label)}
      </Label>
      <Input
        id={`${idPrefix}-${key}`}
        type={type}
        value={settings[key]}
        onChange={(event) => onChange({ ...settings, [key]: event.target.value })}
        required
        aria-invalid={invalid.includes(key)}
        aria-describedby={invalid.includes(key) ? `${idPrefix}-${key}-error` : undefined}
      />
      {invalid.includes(key) && (
        <FieldError id={`${idPrefix}-${key}-error`}>
          {t(settings[key].trim() ? WALLET_PROBLEM[key] : "fieldRequired")}
        </FieldError>
      )}
    </div>
  ));
}

export function WalletRuntimeEditor({
  registerSave,
  onDirtyChange,
  view,
  pending,
  onSave,
  onInvalid,
}: {
  pending: boolean;
  view: "fields" | "appearance" | "artwork" | "delivery";
  onSave: () => void;
  /** Brings the fields to correct into view. */
  onInvalid: () => void;
  registerSave: (save: (() => Promise<void>) | null) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [settings, setSettings] = useState<WalletSettings | null>(null);
  const [checked, setChecked] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [optionText, setOptionText] = useState({
    appleOptions: "{}",
    googleClassOptions: "{}",
    googleObjectOptions: "{}",
  });
  const [alert, setAlert] = useState(BLANK_ALERT);
  const [confirm, setConfirm] = useState(false);
  const [alertChecked, setAlertChecked] = useState(false);
  const missingAlert = (["title", "body"] as const).filter((field) =>
    Object.values(alert[field]).some((value) => !value.trim()),
  );
  const [operation, setOperation] = useState<Operation | null>(null);

  const invalid = checked && settings ? invalidSettings(settings) : [];
  const showInvalid = useEffectEvent(() => {
    setChecked(true);
    onInvalid();
    focusFirstInvalid(document.getElementById(`${id}-appearance`));
  });

  const options = {
    appleOptions: parsedOptions(optionText.appleOptions),
    googleClassOptions: parsedOptions(optionText.googleClassOptions),
    googleObjectOptions: parsedOptions(optionText.googleObjectOptions),
  };
  const changeOptions = (key: OptionKey, value: Record<string, unknown>) =>
    setOptionText((current) => ({ ...current, [key]: JSON.stringify(value, null, 2) }));
  const {
    data,
    error: loadError,
    reload,
    refresh,
    mutate,
  } = useServerResource(["event", "wallet"], (signal) =>
    api.get<WalletSettings>("/api/event/wallet", { signal }),
  );
  const dirty =
    !!settings &&
    (JSON.stringify({ ...settings, artwork: null, artworkDefaults: null }) !== savedSnapshot ||
      OPTION_KEYS.some((key) => optionText[key] !== optionsToText(settings)[key]));

  const applySettings = useCallback((value: WalletSettings) => {
    setError(null);
    setSettings(value);
    setOptionText(optionsToText(value));
    setSavedSnapshot(JSON.stringify({ ...value, artwork: null, artworkDefaults: null }));
  }, []);

  const applyRead = useEffectEvent((value: WalletSettings | null) => {
    if (!value) {
      setSettings(null);
      return;
    }
    if (!dirty) applySettings(value);
  });
  useEffect(() => applyRead(data), [data]);
  useLiveReload(REALTIME_SCOPES.PUBLIC_CONTENT, [EVENTS.DATA_CHANGED], refresh);

  useEffect(() => {
    if (!operation?.queued) return;
    let active = true;
    const timer = setInterval(() => {
      void revalidateServerState(["event", "wallet", "operation", operation.id], (signal) =>
        api.get<Operation>(`/api/event/wallet/operations/${operation.id}`, { signal }),
      )
        .then((value) => {
          if (active) setOperation(value);
        })
        .catch((err) => {
          if (active) {
            setError(apiErrorText(err, t, t("walletOperationError")));
          }
        });
    }, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [operation?.id, operation?.queued, t]);
  const report = (err: unknown) =>
    toast.error(apiErrorText(err, t, t("walletOperationError")), t("toastWalletSettings"));
  // H28: the Wallet category owns one Save; artwork and delivery keep their own lifecycle.
  useEffect(() => {
    onDirtyChange(dirty);
    registerSave(
      settings
        ? async () => {
            const { artwork: _artwork, artworkDefaults: _defaults, ...body } = settings;
            if (invalidSettings(settings).length > 0) {
              showInvalid();
              throw new Error(t("walletFixAppearance"));
            }
            let parsed: Record<OptionKey, unknown>;
            try {
              parsed = {
                appleOptions: JSON.parse(optionText.appleOptions),
                googleClassOptions: JSON.parse(optionText.googleClassOptions),
                googleObjectOptions: JSON.parse(optionText.googleObjectOptions),
              };
            } catch {
              throw new Error(t("walletInvalidOptions"));
            }
            const next = await api.put<WalletSettings>("/api/event/wallet", { ...body, ...parsed });
            mutate(next);
            applySettings(next);
          }
        : null,
    );
    return () => {
      registerSave(null);
      onDirtyChange(false);
    };
  }, [applySettings, dirty, settings, optionText, registerSave, onDirtyChange, t, mutate]);
  async function restoreDefaults() {
    setBusy(true);
    try {
      const value = await api.delete<WalletSettings>("/api/event/wallet");
      mutate(value);
      applySettings(value);
      toast.success(t("saved"), { compactTitle: t("toastWalletSettings") });
    } catch (err) {
      report(err);
    } finally {
      setBusy(false);
    }
  }
  async function upload(slot: WalletArtworkSlot, files: Partial<Record<WalletArtworkScale, File>>) {
    setBusy(true);
    try {
      const form = new FormData();
      for (const [scale, file] of Object.entries(files))
        form.append(Number(scale) === 1 ? "file" : `file${scale}x`, file);
      const next = await apiUpload<WalletSettings>(`/api/event/wallet/artwork/${slot}`, form);
      invalidateServerState(["event", "wallet"]);
      setSettings((value) => (value ? { ...value, artwork: next.artwork } : next));
      return true;
    } catch (err) {
      report(err);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function reset(slot: WalletArtworkSlot) {
    setBusy(true);
    try {
      const next = await api.delete<WalletSettings>(`/api/event/wallet/artwork/${slot}`);
      invalidateServerState(["event", "wallet"]);
      setSettings((value) => (value ? { ...value, artwork: next.artwork } : next));
    } catch (err) {
      report(err);
    } finally {
      setBusy(false);
    }
  }
  async function send(kind: "refresh" | "alert") {
    setBusy(true);
    try {
      setOperation(
        await api.post<Operation>(
          "/api/event/wallet/operations",
          kind === "alert" ? { kind, translations: alertByLanguage(alert) } : { kind },
        ),
      );
      setConfirm(false);
      toast.success(t("walletOperationQueued"), { compactTitle: t("toastWalletSettings") });
    } catch (err) {
      report(err);
    } finally {
      setBusy(false);
    }
  }
  if (loadError && !settings)
    return (
      <LoadFailure title={t("couldNotLoadEventSettings")} error={loadError} onRetry={reload} />
    );
  if (!settings)
    return (
      <SkeletonRegion>
        <SkeletonForm />
      </SkeletonRegion>
    );
  return (
    <fieldset
      disabled={pending}
      hidden={view === "fields"}
      className="space-y-(--space-within-section)"
    >
      <TabsContent value="appearance" forceMount hidden={view !== "appearance"}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
          id={`${id}-appearance`}
          noValidate
          hidden={view !== "appearance"}
          className="space-y-(--space-within-section)"
        >
          <button type="submit" hidden />
          <PageSection prominent title={t("walletAppearanceTitle")}>
            <fieldset disabled={busy} className="space-y-(--space-within-section)">
              <div className="space-y-2 sm:max-w-72">
                <Label htmlFor={`${id}-backgroundColor`} required>
                  {t("walletBackgroundColor")}
                </Label>
                <Input
                  required
                  id={`${id}-backgroundColor`}
                  type="color"
                  value={settings.backgroundColor}
                  onChange={(event) =>
                    setSettings({ ...settings, backgroundColor: event.target.value })
                  }
                />
              </div>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <WalletSettingInputs
                  idPrefix={id}
                  fields={[
                    ["websiteUrl", "walletWebsiteUrl"],
                    ["scheduleUrl", "walletScheduleUrl"],
                  ]}
                  settings={settings}
                  onChange={setSettings}
                  invalid={invalid}
                />
              </div>
              {(
                [
                  ["showDirections", "walletDirectionsAction"],
                  ["showSchedule", "walletScheduleAction"],
                ] as const
              ).map(([key, label]) => (
                <SwitchRow
                  key={key}
                  plain
                  id={`${id}-${key}`}
                  label={t(label)}
                  labelClassName="font-medium"
                  checked={settings[key]}
                  disabled={busy}
                  onCheckedChange={(value) => setSettings({ ...settings, [key]: value })}
                />
              ))}
            </fieldset>
          </PageSection>
          <PageSection prominent title={t("walletAppleDetailsTitle")}>
            <fieldset disabled={busy} className="space-y-(--space-within-section)">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <WalletSettingInputs
                  idPrefix={id}
                  fields={[
                    ["foregroundColor", "walletForegroundColor"],
                    ["labelColor", "walletLabelColor"],
                  ]}
                  settings={settings}
                  onChange={setSettings}
                  type="color"
                  invalid={invalid}
                />
                <div className="space-y-2">
                  <Label htmlFor={`${id}-store`}>{t("walletAppleAppStore")}</Label>
                  <Input
                    id={`${id}-store`}
                    type="number"
                    min="1"
                    value={settings.appleAppStoreId ?? ""}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        appleAppStoreId: event.target.value ? Number(event.target.value) : null,
                      })
                    }
                  />
                </div>
              </div>
              <ApplePassOptions
                options={options.appleOptions}
                onChange={(value) => changeOptions("appleOptions", value)}
              />
            </fieldset>
            <Disclosure label={t("walletNativeOptions")}>
              <div className="space-y-4">
                <p className="text-muted-foreground text-sm">{t("walletNativeOptionsHelp")}</p>
                <Label htmlFor={`${id}-appleOptions`}>{t("walletAppleOptions")}</Label>
                <Textarea
                  id={`${id}-appleOptions`}
                  value={optionText.appleOptions}
                  onChange={(event) =>
                    setOptionText({ ...optionText, appleOptions: event.target.value })
                  }
                  className="min-h-40 font-mono text-sm"
                  spellCheck={false}
                />
              </div>
            </Disclosure>
          </PageSection>
          <PageSection prominent title={t("walletGoogleDetailsTitle")}>
            <fieldset disabled={busy} className="space-y-(--space-within-section)">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <WalletSettingInputs
                  idPrefix={id}
                  fields={[
                    ["androidPackageName", "walletAndroidPackage"],
                    ["androidStoreUrl", "walletAndroidStore"],
                  ]}
                  settings={settings}
                  onChange={setSettings}
                  invalid={invalid}
                />
              </div>
              <GooglePassOptions
                options={options.googleClassOptions}
                onChange={(value) => changeOptions("googleClassOptions", value)}
              />
            </fieldset>
            <Disclosure label={t("walletNativeOptions")}>
              <div className="space-y-4">
                <p className="text-muted-foreground text-sm">{t("walletNativeOptionsHelp")}</p>
                {(
                  [
                    ["googleClassOptions", "walletGoogleClassOptions"],
                    ["googleObjectOptions", "walletGoogleObjectOptions"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-2">
                    <Label htmlFor={`${id}-${key}`}>{t(label)}</Label>
                    <Textarea
                      id={`${id}-${key}`}
                      value={optionText[key]}
                      onChange={(event) =>
                        setOptionText({ ...optionText, [key]: event.target.value })
                      }
                      className="min-h-40 font-mono text-sm"
                      spellCheck={false}
                    />
                  </div>
                ))}
              </div>
            </Disclosure>
          </PageSection>
        </form>
        <div hidden={view !== "appearance"} className="space-y-3">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void restoreDefaults()}
          >
            {t("walletResetDefaults")}
          </Button>
        </div>
      </TabsContent>
      <TabsContent
        value="artwork"
        forceMount
        hidden={view !== "artwork"}
        className="space-y-(--page-section-gap)"
      >
        {artworkSections.map(({ platform, title, help }) => (
          <PageSection key={platform} prominent title={t(title)}>
            <p className="pb-3 text-muted-foreground text-sm">{t(help)}</p>
            <div className="space-y-(--space-within-section)">
              {WALLET_ARTWORK_SLOTS.filter((slot) => slot.startsWith(platform)).map((slot) => (
                <ArtworkSlotEditor
                  key={slot}
                  slot={slot}
                  settings={settings}
                  busy={busy}
                  onUpload={upload}
                  onReset={reset}
                />
              ))}
            </div>
          </PageSection>
        ))}
      </TabsContent>
      <TabsContent value="delivery" forceMount hidden={view !== "delivery"}>
        <PageSection prominent namedBy="view" title={t("walletDeliveryTitle")}>
          <p className="pb-3 text-muted-foreground text-sm">{t("walletDeliveryHelp")}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void send("refresh")}
          >
            {t("walletRefreshPasses")}
          </Button>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              setAlertChecked(true);
              if (missingAlert[0])
                document.getElementById(`${id}-alert-${missingAlert[0]}`)?.focus();
              else if (i18nOverLimit(alert.body, ALERT_BODY_MAX))
                document.getElementById(`${id}-alert-body`)?.focus();
              else setConfirm(true);
            }}
            className="space-y-4"
          >
            <MultilingualInput
              id={`${id}-alert-title`}
              label={t("walletAlertTitle")}
              required
              maxLength={100}
              disabled={busy}
              value={alert.title}
              onChange={(title) => setAlert({ ...alert, title })}
              errorId={
                alertChecked && missingAlert.includes("title")
                  ? `${id}-alert-title-error`
                  : undefined
              }
            />
            {alertChecked && missingAlert.includes("title") && (
              <FieldError id={`${id}-alert-title-error`}>{t("allLanguagesRequired")}</FieldError>
            )}
            <MultilingualInput
              id={`${id}-alert-body`}
              label={t("walletAlertBody")}
              required
              textarea
              maxLength={ALERT_BODY_MAX}
              disabled={busy}
              value={alert.body}
              onChange={(body) => setAlert({ ...alert, body })}
              errorId={
                alertChecked && missingAlert.includes("body") ? `${id}-alert-body-error` : undefined
              }
            />
            {alertChecked && missingAlert.includes("body") && (
              <FieldError id={`${id}-alert-body-error`}>{t("allLanguagesRequired")}</FieldError>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={busy}>
                {t("walletSendAlert")}
              </Button>
              <TranslateButton
                texts={reviewTextsOf(alert, t)}
                onApply={(approved) => setAlert((texts) => applyReviewedTexts(texts, approved))}
                disabled={busy}
              />
            </div>
          </form>
          <div role="status" aria-live="polite" className="text-sm">
            {operation
              ? t("walletDeliveryCounts", {
                  sent: operation.sent,
                  total: operation.total,
                  queued: operation.queued,
                  failed: operation.failed,
                  skipped: operation.skipped,
                })
              : ""}
          </div>
          {error && <ContextualError message={error} />}
        </PageSection>
      </TabsContent>
      <AlertModal
        open={confirm}
        onOpenChange={setConfirm}
        title={t("walletSendAlertQuestion")}
        description={t("walletAlertConfirm")}
        cancelLabel={t("cancel")}
        confirmLabel={t("walletSendAlert")}
        warning
        pending={busy}
        onConfirm={() => void send("alert")}
      />
    </fieldset>
  );
}
