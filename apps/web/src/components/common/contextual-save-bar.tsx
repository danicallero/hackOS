"use client";

import { useEffect, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { ShortcutTooltip } from "@/components/common/shortcut-hint";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { SAVE_SHORTCUT_ATTR } from "@/lib/shortcuts";

/** The canvas's horizontal extent, so the bar spans it and never the sidebar. */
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
 * The one save of a settings page (docs/ui-standard.md §1 T4): pinned to the
 * bottom of the canvas and shown only while there are unsaved changes, so it
 * never covers the rows it saves. Render it inside the `<form>` it submits.
 */
export function ContextualSaveBar({
  dirty,
  pending,
  disabled = false,
  onDiscard,
}: {
  dirty: boolean;
  pending: boolean;
  /** An invalid draft keeps the bar but cannot be saved. */
  disabled?: boolean;
  onDiscard: () => void;
}) {
  const { t } = useLocale();
  const visible = dirty || pending;
  const bounds = useMainBounds(visible);
  if (!visible) return null;
  return (
    <>
      {/* Keeps the last field reachable above the pinned bar. */}
      <div aria-hidden="true" className="h-16" />
      <section
        data-contextual-save-bar=""
        aria-label={t("unsavedChanges")}
        className="fixed inset-x-0 bottom-(--cookie-notice-inset,0px) z-20 border-t bg-shell pb-[env(safe-area-inset-bottom)]"
        style={bounds ? { left: bounds.left, width: bounds.width, right: "auto" } : undefined}
      >
        <div className="flex min-h-14 items-center justify-end gap-3 px-4 sm:px-6">
          {/* A phone has room for the two buttons only; the state stays announced. */}
          <p role="status" className="min-w-0 flex-1 text-sm font-medium max-sm:sr-only">
            {pending ? t("saveStateSaving") : t("unsavedChanges")}
          </p>
          <ActionGroup>
            <Button type="button" variant="outline" disabled={pending} onClick={onDiscard}>
              {t("discardAction")}
            </Button>
            <ShortcutTooltip shortcut="save">
              <SubmitButton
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
  );
}
