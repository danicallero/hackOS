"use client";

import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { MoonIcon } from "@phosphor-icons/react/dist/csr/Moon";
import { SunIcon } from "@phosphor-icons/react/dist/csr/Sun";
import { useTheme } from "next-themes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";

export function ThemeMenuItems() {
  const { theme, setTheme } = useTheme();
  const { t } = useLocale();
  return (
    <>
      <DropdownMenuItem
        role="menuitemradio"
        aria-checked={theme === "light"}
        onClick={() => setTheme("light")}
      >
        <SunIcon aria-hidden="true" className="size-4" /> {t("light")}
      </DropdownMenuItem>
      <DropdownMenuItem
        role="menuitemradio"
        aria-checked={theme === "dark"}
        onClick={() => setTheme("dark")}
      >
        <MoonIcon aria-hidden="true" className="size-4" /> {t("dark")}
      </DropdownMenuItem>
      <DropdownMenuItem
        role="menuitemradio"
        aria-checked={theme === "system"}
        onClick={() => setTheme("system")}
      >
        <MonitorIcon aria-hidden="true" className="size-4" /> {t("system")}
      </DropdownMenuItem>
    </>
  );
}

export function ThemeToggle() {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="ghost" label={t("toggleTheme")}>
          <SunIcon
            aria-hidden="true"
            className="scale-100 rotate-0 transition-[opacity,transform] duration-(--motion-base) dark:scale-0 dark:-rotate-90"
          />
          <MoonIcon
            aria-hidden="true"
            className="absolute scale-0 rotate-90 transition-[opacity,transform] duration-(--motion-base) dark:scale-100 dark:rotate-0"
          />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <ThemeMenuItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
