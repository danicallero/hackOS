import { CommandPalette } from "@/components/common/command-palette";
import { QuickArrival } from "@/components/common/quick-arrival";
import { AppSidebar, NotificationSidebarTrigger } from "@/components/layout/app-sidebar";
import { AuthGuard } from "@/components/layout/auth-guard";
import { EditionNotice } from "@/components/layout/edition-notice";
import { MAIN_CONTENT_ID, SkipLink } from "@/components/layout/skip-link";
import { VerificationBanner } from "@/components/layout/verification-banner";
import { OnboardingBanner, OnboardingSettled } from "@/components/onboarding/onboarding-banner";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

/**
 * Authenticated app shell: a capability-filtered navigation panel and an
 * uninterrupted content canvas. Each page owns its `PageHeader` and h1.
 * The canvas is the page's only `<main>`; the skip link before the sidebar
 * is the first tab stop and moves focus there (#1172, #1173).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <SidebarProvider className="xl:has-data-judging-page:h-svh xl:has-data-judging-page:overflow-hidden">
        <SkipLink />
        <AppSidebar />
        <SidebarInset className="group/shell min-h-0 min-w-0 bg-shell xl:has-data-judging-page:overflow-hidden">
          <EditionNotice />
          <VerificationBanner />
          <OnboardingBanner />
          <CommandPalette />
          <QuickArrival />
          <main
            id={MAIN_CONTENT_ID}
            data-app-main=""
            tabIndex={-1}
            className="relative flex min-h-0 min-w-0 flex-1 flex-col px-4 pt-3 pb-6 md:px-8 md:pt-6 md:pb-8 xl:has-data-judging-page:overflow-hidden outline-none"
          >
            {/* On phones the sidebar control opens the page's title row, below any shell notice,
                so every title reserves the same room for it (PageHeader). */}
            <div data-shell-sidebar-trigger className="absolute top-3 left-4 z-nav md:hidden">
              <NotificationSidebarTrigger className="bg-background/90 backdrop-blur" />
            </div>
            {/* docs/ui-standard.md §1: content keeps the sidebar's edge at every width; PageLayout
                chooses the reading width and operational workspaces may use the full canvas. */}
            <div className="flex min-h-0 w-full max-w-7xl flex-1 flex-col has-data-wide:max-w-none">
              <OnboardingSettled>{children}</OnboardingSettled>
            </div>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </AuthGuard>
  );
}
