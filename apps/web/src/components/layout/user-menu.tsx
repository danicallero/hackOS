"use client";

import { shouldShowEditionSelector } from "@hackos/shared/editions";
import { AndroidLogoIcon } from "@phosphor-icons/react/dist/csr/AndroidLogo";
import { AppleLogoIcon } from "@phosphor-icons/react/dist/csr/AppleLogo";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { DeviceMobileIcon } from "@phosphor-icons/react/dist/csr/DeviceMobile";
import { GithubLogoIcon } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { MoonIcon } from "@phosphor-icons/react/dist/csr/Moon";
import { SignOutIcon } from "@phosphor-icons/react/dist/csr/SignOut";
import { SunIcon } from "@phosphor-icons/react/dist/csr/Sun";
import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useRef } from "react";
import { LanguageMenuItems } from "@/components/common/language-select";
import { ThemeMenuItems } from "@/components/common/theme-toggle";
import { UserAvatar } from "@/components/common/user-avatar";
import { APP_STORE_LINKS } from "@/components/onboarding/onboarding-steps";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEditions, useViewedEditionKey } from "@/hooks/use-editions";
import { useIsTruncated } from "@/hooks/use-is-truncated";
import { signOut } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { setViewedEdition } from "@/lib/viewed-edition";

/** H4 */
export function UserMenu({ className }: { className?: string }) {
  const router = useRouter();
  const { me, refresh } = useSessionContext();
  const { t } = useLocale();
  const { theme } = useTheme();
  const { state: sidebarState, isMobile } = useSidebar();
  const identityRef = useRef<HTMLSpanElement>(null);
  const identityTruncated = useIsTruncated(identityRef, `${me?.name ?? ""}${me?.email ?? ""}`);
  const { editions, current: currentKey } = useEditions();
  const viewedKey = useViewedEditionKey();
  if (!me) return null;
  const displayName = [me.name, me.surname].filter(Boolean).join(" ") || me.email;

  async function handleSignOut() {
    await signOut();
    // AuthGuard owns the route transition once the session becomes
    // unauthenticated. Issuing another push here races that replacement.
    await refresh();
  }

  // The full identity is shown on hover only where the row hides part of it.
  const identityHidden = identityTruncated || (sidebarState === "collapsed" && !isMobile);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className={cn(
                "flex-1 justify-start gap-2 px-2 py-1 text-left group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!",
                className,
              )}
            >
              <UserAvatar
                userId={me.id}
                decorative
                name={displayName}
                image={me.image}
                className="size-7 group-data-[collapsible=icon]:size-6"
              />
              <span
                ref={identityRef}
                className="min-w-0 flex-1 group-data-[collapsible=icon]:sr-only"
              >
                <span className="block truncate type-label">{me.name || me.email}</span>
                {me.name && (
                  <>
                    {" "}
                    <span className="block truncate type-meta">{me.email}</span>
                  </>
                )}
              </span>
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        {identityHidden && (
          <TooltipContent side="right" className="flex flex-col">
            {me.name && <span>{displayName}</span>}
            <span>{me.email}</span>
          </TooltipContent>
        )}
      </Tooltip>
      <DropdownMenuContent align="end" sideOffset={8} className="ml-2 w-56">
        <DropdownMenuLabel className="flex items-center gap-3">
          {
            <UserAvatar
              userId={me.id}
              decorative
              name={displayName}
              image={me.image}
              className="size-10"
            />
          }
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{displayName}</span>
            <span className="truncate type-meta font-normal">{me.email}</span>
            <span className="mt-1 type-meta font-normal capitalize">{me.visibleRoleName}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings/profile">
            <UserIcon aria-hidden="true" className="size-4" /> {t("profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <DeviceMobileIcon aria-hidden="true" className="size-4" /> {t("onboardingGetApp")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem asChild>
              <a href={APP_STORE_LINKS.ios} target="_blank" rel="noopener noreferrer">
                <AppleLogoIcon aria-hidden="true" className="size-4" /> App Store
                <ArrowSquareOutIcon aria-hidden="true" className="ml-auto size-4" />
                <span className="sr-only">{t("opensInNewTab")}</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={APP_STORE_LINKS.android} target="_blank" rel="noopener noreferrer">
                <AndroidLogoIcon aria-hidden="true" className="size-4" /> Google Play
                <ArrowSquareOutIcon aria-hidden="true" className="ml-auto size-4" />
                <span className="sr-only">{t("opensInNewTab")}</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={APP_STORE_LINKS.apk}>
                <GithubLogoIcon aria-hidden="true" className="size-4" />{" "}
                {t("onboardingDownloadApk")}
              </a>
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <TranslateIcon aria-hidden="true" className="size-4" /> {t("language")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <LanguageMenuItems />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {shouldShowEditionSelector(editions) && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <CalendarDotsIcon aria-hidden="true" className="size-4" /> {t("edition")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={viewedKey ?? currentKey ?? ""}
                onValueChange={(value) => {
                  setViewedEdition(value === currentKey ? null : value);
                  // Server-rendered pages (the gallery) read the edition cookie.
                  router.refresh();
                }}
              >
                {editions.map((edition) => (
                  <DropdownMenuRadioItem key={edition.eventKey} value={edition.eventKey}>
                    {edition.name}
                    {edition.isCurrent && (
                      <span className="ml-auto pl-3 type-meta">{t("editionCurrent")}</span>
                    )}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {sidebarState === "collapsed" && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {theme === "dark" ? (
                <MoonIcon aria-hidden="true" className="size-4" />
              ) : theme === "light" ? (
                <SunIcon aria-hidden="true" className="size-4" />
              ) : (
                <MonitorIcon aria-hidden="true" className="size-4" />
              )}
              {t("toggleTheme")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <ThemeMenuItems />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut}>
          <SignOutIcon aria-hidden="true" className="size-4" /> {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
