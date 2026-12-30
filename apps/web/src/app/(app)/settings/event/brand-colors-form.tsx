"use client";

import {
  BRAND_COLOR_DEFAULTS,
  BRAND_COLORS,
  type BrandColor,
  type BrandColorChanges,
  type BrandColors,
  brandColorsUnderDark,
  unreadableBrandPairs,
} from "@hackos/shared/brand-colors";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { useId, useState } from "react";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { FieldRow } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useSaveError } from "@/hooks/use-save-error";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { SettingsLoadState } from "./settings-load-state";
import { useSettingsDraft } from "./use-settings-draft";

const PATH = "/api/brand/colors";

const NAMES: Record<BrandColor | "beacon", MessageKey> = {
  dark: "brandColorDark",
  light: "brandColorLight",
  sky: "brandColorSky",
  accent: "brandColorAccent",
  highlight: "brandColorHighlight",
  beacon: "brandColorBeacon",
};

/** Of what was edited here, what is not already saved. */
const changesOf = (saved: BrandColors, edits: BrandColorChanges): BrandColorChanges =>
  Object.fromEntries(
    BRAND_COLORS.filter(
      (color) => edits[color] !== undefined && edits[color] !== (saved[color] ?? null),
    ).map((color) => [color, edits[color]]),
  );

const withEdits = (saved: BrandColors, edits: BrandColorChanges): BrandColors =>
  Object.fromEntries(Object.entries({ ...saved, ...edits }).filter(([, value]) => value !== null));

const isRefused = (colors: BrandColors) =>
  brandColorsUnderDark(colors).length > 0 || unreadableBrandPairs(colors).length > 0;

/** The colors of the edition that a text would not be read with, by the one that causes it. */
function clashesOf(colors: BrandColors) {
  const clashes = new Map<string, (BrandColor | "beacon")[]>();
  for (const [text, ground] of unreadableBrandPairs(colors)) {
    const [color, other] = colors[ground] ? [ground, text] : [text, ground];
    clashes.set(color, [...(clashes.get(color) ?? []), other]);
  }
  return clashes;
}

/** #2138. `children` go between the form and its save bar, whose space would move them. */
export function BrandColorsForm({
  onDirtyChange,
  children,
}: {
  onDirtyChange: (dirty: boolean) => void;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const id = useId();
  const [pending, setPending] = useState(false);
  const resource = useServerResource(["brand", "colors"], (signal) =>
    api.get<BrandColors>(PATH, { signal }),
  );
  const saved = resource.data ?? {};
  // Only what is edited here: what somebody else saves meanwhile has to stay.
  const {
    part,
    draft: edits,
    error,
    reload,
    update,
  } = useSettingsDraft<BrandColors, BrandColorChanges>({
    resource,
    toDraft: () => ({}),
    isSame: (_, changed) => Object.keys(changesOf(saved, changed)).length === 0,
    isInvalid: (changed) => isRefused(withEdits(saved, changed)),
    write: (changed) => api.patch<BrandColors>(PATH, changesOf(saved, changed)),
    titleKey: "brandColors",
    saveErrorKey: "couldNotSaveBrandColors",
  });
  const { saveError, failSave, clearSaveError } = useSaveError(edits);
  const [, setSaveState] = useCategorySaveState(part.dirty, onDirtyChange);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !part.dirty || part.invalid) return;
    setPending(true);
    setSaveState("saving");
    clearSaveError();
    try {
      await part.save();
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("brandColors") });
    } catch (err) {
      setSaveState("error");
      failSave(apiErrorText(err, t, t("couldNotSaveBrandColors")));
    } finally {
      setPending(false);
    }
  }

  const colors = withEdits(saved, edits ?? {});
  const clashes = clashesOf(colors);
  const underDark = brandColorsUnderDark(colors);
  const errorOf = (color: BrandColor) => {
    const [key, others]: [MessageKey, readonly (BrandColor | "beacon")[]] =
      color === "dark" && underDark.length > 0
        ? ["brandColorDarkTooLight", underDark]
        : ["brandColorUnreadable", clashes.get(color) ?? []];
    return others.length > 0 && t(key, { names: others.map((name) => t(NAMES[name])).join(", ") });
  };
  return (
    <>
      <form id={id} onSubmit={submit} noValidate className="min-w-0">
        <AnnotatedSection title={t("brandColors")}>
          {edits ? (
            <div className="grid grid-cols-2 gap-x-(--column-gap) sm:grid-cols-3">
              {BRAND_COLORS.map((color) => (
                <FieldRow
                  key={color}
                  id={`${id}-${color}`}
                  label={t(NAMES[color])}
                  error={errorOf(color) || undefined}
                >
                  <Input
                    id={`${id}-${color}`}
                    type="color"
                    className="w-20 p-1"
                    disabled={pending}
                    value={colors[color] ?? BRAND_COLOR_DEFAULTS[color]}
                    onChange={(event) => {
                      const { value } = event.target;
                      update((current) => ({ ...current, [color]: value }));
                    }}
                  />
                  {colors[color] && (
                    <IconButton
                      variant="ghost"
                      label={t("brandColorReset", { name: t(NAMES[color]) })}
                      disabled={pending}
                      onClick={() => {
                        update((current) => ({ ...current, [color]: null }));
                        document.getElementById(`${id}-${color}`)?.focus();
                      }}
                    >
                      <ArrowCounterClockwiseIcon aria-hidden="true" />
                    </IconButton>
                  )}
                </FieldRow>
              ))}
            </div>
          ) : (
            <SettingsLoadState error={error} errorKey="couldNotLoadBrandColors" onRetry={reload}>
              <SkeletonRows rows={BRAND_COLORS.length} compact />
            </SettingsLoadState>
          )}
        </AnnotatedSection>
      </form>
      {children}
      <ContextualSaveBar
        form={id}
        dirty={part.dirty}
        pending={pending}
        disabled={part.invalid}
        error={saveError}
        onDiscard={() => {
          clearSaveError();
          part.discard();
        }}
      />
    </>
  );
}
