"use client";

import { IconContext } from "@phosphor-icons/react/dist/lib/context";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "next-themes";
import { ToastUndoLabel } from "@/components/common/toast-undo-label";
import { UnsavedChangesProvider } from "@/components/common/unsaved-changes-provider";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { MaintenanceGate } from "@/components/layout/maintenance-gate";
import { RouteFocus } from "@/components/layout/route-focus";
import { Toaster } from "@/components/ui/sileo";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useExitCutShort } from "@/hooks/use-exit-cut-short";
import { LocaleProvider } from "@/lib/i18n";
import { usePageZoom } from "@/lib/page-zoom";
import { SessionProvider } from "@/lib/session";
import { setUndoLabel } from "@/lib/toast";

setUndoLabel(ToastUndoLabel);

/**
 * H8/H55. There is no global reload on mutation: each page owns a scoped `useLiveQuery` (or
 * `useLiveReload`/`useEventSource`), so another user's write never resets this tab's scroll, modal
 * or form.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  usePageZoom();
  useExitCutShort();
  // The kiosk TV (H41) is never touched by anyone, so a banner that only
  // dismisses on click would sit there forever, permanently covering rooms.
  const isKiosk = pathname?.startsWith("/tv");
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <IconContext.Provider value={{ size: 24, weight: "regular", color: "currentColor" }}>
        <SessionProvider>
          <LocaleProvider>
            <TooltipProvider>
              <RouteFocus />
              <UnsavedChangesProvider>
                <MaintenanceGate>{children}</MaintenanceGate>
              </UnsavedChangesProvider>
            </TooltipProvider>
            {!isKiosk && <CookieNotice />}
            <Toaster position="top-right" />
          </LocaleProvider>
        </SessionProvider>
      </IconContext.Provider>
    </ThemeProvider>
  );
}
