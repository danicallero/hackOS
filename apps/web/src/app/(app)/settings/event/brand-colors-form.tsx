"use client";

import {
  BRAND_COLOR_DEFAULTS,
  BRAND_COLORS,
  type BrandColor,
  type BrandColorChanges,
  type BrandColors,
  unreadableBrandPairs,
} from "@hackos/shared/brand-colors";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { useId, useState } from "react";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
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

const NAMES: Record<BrandColor, MessageKey> = {
  dark: "brandColorDark",
  light: "brandColorLight",
  sky: "brandColorSky",
  accent: "brandColorAccent",
  highlight: "brandColorHighlight",
};

function changesOf(saved: BrandColors, draft: BrandColors): BrandColorChanges {
  const changed = BRAND_COLORS.filter((color) => saved[color] !== draft[color]);
  return Object.fromEntries(changed.map((color) => [color, draft[color] ?? null]));
}

const withoutColor = (colors: BrandColors, color: BrandColor): BrandColors =>
  Object.fromEntries(Object.entries(colors).filter(([name]) => name !== color));

/** The colors of the edition that a text would not be read with, by the one that causes it. */
function clashesOf(draft: BrandColors): Map<BrandColor, BrandColor[]> {
  const clashes = new Map<BrandColor, BrandColor[]>();
  for (const [text, ground] of unreadableBrandPairs(draft)) {
    const [color, other] = draft[ground] ? [ground, text] : [text, ground];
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
  const { part, draft, error, reload, update } = useSettingsDraft<BrandColors, BrandColors>({
    resource,
    toDraft: (stored) => stored,
    isSame: (a, b) => Object.keys(changesOf(a, b)).length === 0,
    isInvalid: (colors) => unreadableBrandPairs(colors).length > 0,
    write: (colors) => api.patch<BrandColors>(PATH, changesOf(resource.data ?? {}, colors)),
    titleKey: "brandColors",
    saveErrorKey: "couldNotSaveBrandColors",
  });
  const { saveError, failSave, clearSaveError } = useSaveError(draft);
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

  const clashes = clashesOf(draft ?? {});
  return (
    <>
      <form id={id} onSubmit={submit} noValidate className="min-w-0">
        <AnnotatedSection title={t("brandColors")}>
          {draft ? (
            <RowGroup>
              {BRAND_COLORS.map((color) => {
                const others = clashes.get(color)?.map((other) => t(NAMES[other]));
                return (
                  <FieldRow
                    key={color}
                    id={`${id}-${color}`}
                    label={t(NAMES[color])}
                    error={others && t("brandColorUnreadable", { names: others.join(", ") })}
                  >
                    <Input
                      id={`${id}-${color}`}
                      type="color"
                      className="w-20 p-1"
                      disabled={pending}
                      value={draft[color] ?? BRAND_COLOR_DEFAULTS[color]}
                      onChange={(event) => {
                        const { value } = event.target;
                        update((colors) => ({ ...colors, [color]: value }));
                      }}
                    />
                    {draft[color] && (
                      <IconButton
                        variant="ghost"
                        label={t("brandColorReset", { name: t(NAMES[color]) })}
                        disabled={pending}
                        onClick={() => {
                          update((colors) => withoutColor(colors, color));
                          document.getElementById(`${id}-${color}`)?.focus();
                        }}
                      >
                        <ArrowCounterClockwiseIcon aria-hidden="true" />
                      </IconButton>
                    )}
                  </FieldRow>
                );
              })}
            </RowGroup>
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
