"use client";

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { usePathname } from "next/navigation";
import { ShellBanner } from "@/components/common/shell-banner";
import { AlertAction } from "@/components/ui/alert";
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
      icon={<EnvelopeSimpleIcon />}
      action={
        <AlertAction
          disabled={cooldown > 0 || resending}
          onClick={() => void resend()}
          loading={resending}
        >
          {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resendEmail")}
        </AlertAction>
      }
    >
      <span className="md:hidden">{t("emailNotVerifiedShort")}</span>
      <span className="hidden md:inline">{t("emailNotVerified")}</span>
    </ShellBanner>
  );
}
