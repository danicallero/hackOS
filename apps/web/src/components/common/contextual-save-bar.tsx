"use client";

import { useEffect, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { ContextualError } from "@/components/common/contextual-error";
import { ShortcutTooltip } from "@/components/common/shortcut-hint";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { SAVE_SHORTCUT_ATTR } from "@/lib/shortcuts";

/** The bar spans the canvas and never the sidebar. */
function useMainBounds(active: boolean) {
  const [bounds, setBounds] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    const main = document.querySelector<HTMLElement>("[data-app-main]");
    if (!main) return;
    const measure = () => {
      const rect = main.getBoundingClientRect();
      setBounds((prev) =>
        prev && prev.left === rect.left && prev.width === rect.width
          ? prev
          : { left: rect.left, width: rect.width },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(main);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active]);
  return bounds;
}

/**
 * docs/ui-standard.md §1 T4: shown only with unsaved changes, so it never covers the rows it saves.
 * Render inside the `<form>` it submits, or name it in `form` when the page has more below. A failed save keeps the bar and says why in it: `useSaveError`
 * holds the reason until the next edit.
 */
export function ContextualSaveBar({
  dirty,
  pending,
  disabled = false,
  error,
  form,
  onDiscard,
}: {
  dirty: boolean;
  pending: boolean;
  disabled?: boolean;
  /** Why the last save failed. */
  error?: React.ReactNode;
  form?: string;
  onDiscard: () => void;
}) {
  const { t } = useLocale();
  const visible = dirty || pending;
  const bounds = useMainBounds(visible);
  const failed = Boolean(error) && !pending;
  const state = pending
    ? t("saveStateSaving")
    : failed
      ? t("saveStateError")
      : visible
        ? t("unsavedChanges")
        : "";
  return (
    <>
      {/* Mounted before it has anything to say: a region born with its text may not be read. */}
      <p role="status" className="sr-only">
        {state}
      </p>
      {visible && (
        <>
          {/* Keeps the last field reachable above the pinned bar. */}
          <div aria-hidden="true" className="pb-16">
            {failed && (
              <div className="invisible px-4 pt-3 sm:px-6">
                <Alert role="none">{error}</Alert>
              </div>
            )}
          </div>
          <section
            data-contextual-save-bar=""
            aria-label={t("unsavedChanges")}
            className="fixed inset-x-0 bottom-(--cookie-notice-inset,0px) z-sticky border-t bg-background pb-[env(safe-area-inset-bottom)]"
            style={bounds ? { left: bounds.left, width: bounds.width, right: "auto" } : undefined}
          >
            {failed && (
              <div className="px-4 pt-3 sm:px-6">
                <ContextualError message={error} />
              </div>
            )}
            <div className="flex min-h-14 items-center justify-end gap-3 px-4 sm:px-6">
              {/* A phone has room for the buttons only. */}
              <p aria-hidden="true" className="min-w-0 flex-1 type-label max-sm:hidden">
                {state}
              </p>
              <ActionGroup>
                <Button type="button" variant="outline" disabled={pending} onClick={onDiscard}>
                  {t("discardAction")}
                </Button>
                <ShortcutTooltip shortcut="save">
                  <SubmitButton
                    form={form}
                    pending={pending}
                    disabled={disabled}
                    {...{ [SAVE_SHORTCUT_ATTR]: pending ? "saving" : "unsaved" }}
                  >
                    {t("saveChanges")}
                  </SubmitButton>
                </ShortcutTooltip>
              </ActionGroup>
            </div>
          </section>
        </>
      )}
    </>
  );
}
