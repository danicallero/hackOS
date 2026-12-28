"use client";

import { usePathname } from "next/navigation";
import { BackLink } from "@/components/common/back-link";
import { DefaultBack } from "@/components/common/page-header";
import { AppShell } from "@/components/layout/app-shell";
import { FullPageSpinner } from "@/components/layout/full-page-spinner";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { useLocale } from "@/lib/i18n";
import { MAIN_CONTENT_ID } from "@/lib/main-content";
import { useSessionContext } from "@/lib/session";

/** H18/H45: public records retain the app shell for signed-in viewers. */
export function PublicContentShell({ children }: { children: React.ReactNode }) {
  const { status } = useSessionContext();
  const pathname = usePathname();
  const { t } = useLocale();
  const publicRecord =
    pathname === "/timetable" ||
    pathname === "/gallery" ||
    pathname.startsWith("/gallery/") ||
    pathname.startsWith("/challenge/");
  if (status === "authenticated" || !publicRecord) return <AppShell>{children}</AppShell>;
  if (status === "loading") return <FullPageSpinner />;
  const back = pathname.startsWith("/gallery/") ? (
    <BackLink href="/gallery" label={t("projectGallery")} />
  ) : (
    <BackLink href="/" label={t("backHome")} />
  );
  return (
    <div className="min-h-dvh">
      <PublicTopBar />
      {/* No sidebar control here, so a phone's titles leave no room for one. */}
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="outline-none mx-auto max-w-7xl px-4 py-6 max-md:[--shell-trigger-room:0px] sm:px-6 lg:py-8"
      >
        <DefaultBack value={back}>{children}</DefaultBack>
      </main>
    </div>
  );
}
