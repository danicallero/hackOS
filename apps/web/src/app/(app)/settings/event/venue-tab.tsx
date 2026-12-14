"use client";

// Venue category: name and GPS, also used on the Apple Wallet pass and its
// lock-screen arrival prompt. Previews the pin so a typo in the coordinates
// is caught before saving instead of at the venue.

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { FormActions } from "@/components/common/form-actions";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { PasswordInput } from "@/components/common/password-input";
import { SectionCard } from "@/components/common/section-card";
import { Input } from "@/components/ui/input";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { parseCoordinate, parseCoordinatePair } from "@/lib/coords";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";
import { SettingsSection } from "./settings-section";

const createSchema = (t: Translate) =>
  z.object({
    venueName: z.string().max(200, t("tooLong")),
    // Strings so an empty input is representable; parsed to number | null on submit.
    venueLatitude: z.string(),
    venueLongitude: z.string(),
    // H42: shown on the venue TV screens, so a scheduled Wi-Fi slot needs
    // nobody at the control page.
    wifiSsid: z.string().max(64, t("tooLong")),
    wifiPassword: z.string().max(128, t("tooLong")),
  });

type Values = z.infer<ReturnType<typeof createSchema>>;

const COORDINATES = [
  { name: "venueLatitude", id: "venue-latitude", labelKey: "venueLatitudeLabel", axis: "lat" },
  { name: "venueLongitude", id: "venue-longitude", labelKey: "venueLongitudeLabel", axis: "lon" },
] as const;

function fromConfig(cfg: EventConfig): Values {
  return {
    venueName: cfg.venueName ?? "",
    venueLatitude: cfg.venueLatitude === null ? "" : String(cfg.venueLatitude),
    venueLongitude: cfg.venueLongitude === null ? "" : String(cfg.venueLongitude),
    wifiSsid: cfg.wifiSsid ?? "",
    wifiPassword: cfg.wifiPassword ?? "",
  };
}

function VenuePreview({
  name,
  lat,
  lon,
}: {
  name: string;
  lat: number | null;
  lon: number | null;
}) {
  const { t } = useLocale();
  const hasPin = lat !== null && lon !== null;

  return (
    <div className="rounded-surface border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <MapPinIcon aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">{name || t("venueNameUnset")}</p>
            <p className="text-muted-foreground text-sm tabular-nums">
              {hasPin ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : t("venuePinUnset")}
            </p>
          </div>
        </div>
        {hasPin && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary inline-flex shrink-0 items-center gap-1 text-sm hover:underline"
          >
            {t("openInMap")}
            <ArrowSquareOutIcon aria-hidden="true" className="size-4" />
          </a>
        )}
      </div>
    </div>
  );
}

export function VenueTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const { config, status, applyConfig } = useEventConfig();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(createSchema(t)),
    defaultValues: {
      venueName: "",
      venueLatitude: "",
      venueLongitude: "",
      wifiSsid: "",
      wifiPassword: "",
    },
  });
  const { reset, formState, control } = form;
  const dirtyFields = formState.dirtyFields;
  // The subscription lets react-hook-form preserve dirty values during reset.
  void dirtyFields;
  const values = useWatch({ control });
  const [saveState, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);

  useEffect(() => {
    if (config) reset(fromConfig(config), { keepDirtyValues: true });
  }, [config, reset]);

  function handleCoordinateInput(raw: string, field: { onChange: (value: string) => void }) {
    const pair = parseCoordinatePair(raw);
    if (pair) {
      form.setValue("venueLatitude", String(pair.lat), { shouldDirty: true });
      form.setValue("venueLongitude", String(pair.lon), { shouldDirty: true });
    } else {
      field.onChange(raw);
    }
  }

  function normalizeCoordinateField(name: "venueLatitude" | "venueLongitude", axis: "lat" | "lon") {
    const raw = form.getValues(name);
    const parsed = parseCoordinate(raw, axis);
    if (parsed === null) return;
    if (String(parsed) !== raw) form.setValue(name, String(parsed), { shouldDirty: true });
    form.clearErrors(name);
  }

  async function onSubmit(values: Values) {
    const venueLatitude =
      values.venueLatitude.trim() === "" ? null : parseCoordinate(values.venueLatitude, "lat");
    const venueLongitude =
      values.venueLongitude.trim() === "" ? null : parseCoordinate(values.venueLongitude, "lon");
    let badCoordinate = false;
    if (values.venueLatitude.trim() !== "" && venueLatitude === null) {
      form.setError("venueLatitude", { message: t("invalidCoordinate") });
      badCoordinate = true;
    }
    if (values.venueLongitude.trim() !== "" && venueLongitude === null) {
      form.setError("venueLongitude", { message: t("invalidCoordinate") });
      badCoordinate = true;
    }
    if (badCoordinate) return;

    setSaveState("saving");
    try {
      const next = await api.put<EventConfig>("/api/event", {
        venueName: values.venueName.trim() || null,
        venueLatitude,
        venueLongitude,
        wifiSsid: values.wifiSsid.trim() || null,
        wifiPassword: values.wifiPassword.trim() || null,
      });
      applyConfig(next);
      reset(fromConfig(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("toastVenueSettings") });
    } catch (err) {
      setSaveState("error");
      toast.error(apiErrorText(err, t, t("couldNotSaveEventSettings")), t("toastVenueSettings"));
    }
  }

  if (!config || status === "error") {
    return <EventConfigLoadState />;
  }
  const venueLatitude = values.venueLatitude ?? "";
  const venueLongitude = values.venueLongitude ?? "";
  const previewLat = venueLatitude.trim() ? parseCoordinate(venueLatitude, "lat") : null;
  const previewLon = venueLongitude.trim() ? parseCoordinate(venueLongitude, "lon") : null;

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="space-y-6 pt-0"
        footer={<FormActions pending={formState.isSubmitting} state={saveState} />}
      >
        <SettingsSection title={t("locationLabel")}>
          <div className="min-w-0 space-y-2">
            <RowGroup>
              <FieldRow
                id="venue-name"
                label={t("venueNameLabel")}
                error={formState.errors.venueName?.message}
              >
                <Input id="venue-name" className="w-full" {...form.register("venueName")} />
              </FieldRow>
              {COORDINATES.map(({ name, id, labelKey, axis }) => (
                <FieldRow
                  key={name}
                  id={id}
                  label={t(labelKey)}
                  error={formState.errors[name]?.message}
                >
                  <Controller
                    control={control}
                    name={name}
                    render={({ field }) => (
                      <Input
                        {...field}
                        id={id}
                        className="w-full"
                        onChange={(event) => handleCoordinateInput(event.target.value, field)}
                        onBlur={() => {
                          normalizeCoordinateField(name, axis);
                          field.onBlur();
                        }}
                      />
                    )}
                  />
                </FieldRow>
              ))}
            </RowGroup>
            <p className="px-4 text-muted-foreground text-sm">{t("coordsFormatsHint")}</p>
            <VenuePreview
              name={(values.venueName ?? "").trim()}
              lat={previewLat}
              lon={previewLon}
            />
          </div>
        </SettingsSection>
        <SettingsSection title={t("venueWifiSectionTitle")}>
          <RowGroup>
            <FieldRow
              id="wifi-ssid"
              label={t("networkNameLabel")}
              error={formState.errors.wifiSsid?.message}
            >
              <Input id="wifi-ssid" className="w-full" {...form.register("wifiSsid")} />
            </FieldRow>
            <FieldRow
              id="wifi-password"
              label={t("password")}
              hint={t("venueWifiVisibilityWarning")}
              error={formState.errors.wifiPassword?.message}
            >
              <div className="w-full">
                <PasswordInput
                  id="wifi-password"
                  aria-describedby="wifi-password-hint"
                  {...form.register("wifiPassword")}
                />
              </div>
            </FieldRow>
          </RowGroup>
        </SettingsSection>
      </SectionCard>
    </form>
  );
}
