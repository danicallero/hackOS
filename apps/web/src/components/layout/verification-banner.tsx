"use client";

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { usePathname } from "next/navigation";
import { ShellBanner } from "@/components/common/shell-banner";
import { Button } from "@/components/ui/button";
import { useVerificationResend } from "@/hooks/use-verification-resend";
import { useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";

/** H1: an unverified account cannot do anything transactional. `next` (#188) brings them back. */
export function VerificationBanner() {
  const me = useMe();
  const { t } = useLocale();
  const pathname = usePathname();
  const { cooldown, resend, resending } = useVerificationResend(
    me?.email ?? "",
    `/verify-email?verified=1&next=${encodeURIComponent(pathname)}`,
  );
  if (!me || me.emailVerified) return null;

  return (
    <ShellBanner
      tone="warning"
      icon={<EnvelopeSimpleIcon aria-hidden="true" className="text-warning size-4 shrink-0" />}
      action={
        <Button
          variant="outline"
          className="border-warning/40 bg-warning/10 text-warning-foreground hover:bg-warning/20 hover:text-warning-foreground"
          disabled={cooldown > 0 || resending}
          onClick={() => void resend()}
          loading={resending}
        >
          {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("verifyNow")}
        </Button>
      }
    >
      <span className="md:hidden">{t("emailNotVerifiedShort")}</span>
      <span className="hidden md:inline">{t("emailNotVerified")}</span>
    </ShellBanner>
  );
}
