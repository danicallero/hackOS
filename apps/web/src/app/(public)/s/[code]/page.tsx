"use client";

// Company tag link fallback (#935): `https://<web host>/s/<code>` is what NFC
// tags and printed QR codes carry. Phones with the app open it there; any
// other browser lands here. Signed in, the tag is collected through the same
// diary scan as the app; signed out, the page offers sign-in and returns here.

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { AuthFrame } from "@/components/auth/auth-frame";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { invalidateDiary } from "@/lib/diary";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { collectErrorKey, type ScanResult } from "./collect";

type State =
  | { status: "collecting" }
  | { status: "collected"; result: ScanResult }
  | { status: "error"; key: MessageKey | null; text: string };

export default function CompanyTagPage() {
  const { t } = useLocale();
  const { code } = useParams<{ code: string }>();
  const { status } = useSessionContext();
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "collecting" });
  const started = useRef<string | null>(null);
  const path = `/s/${encodeURIComponent(code)}`;

  useEffect(() => {
    if (status !== "authenticated" || started.current === code) return;
    started.current = code;
    setState({ status: "collecting" });
    api
      .post<ScanResult>("/api/me/diary/scan", { code })
      .then((result) => {
        invalidateDiary();
        if (started.current !== code) return;
        setState({ status: "collected", result });
        // A scanned stand opens the company's own page; it already says who they are.
        if (result.kind !== "person" && result.sponsor) {
          router.replace(`/companies/${result.sponsor.enterpriseId}`);
        }
      })
      .catch((err: unknown) => {
        if (started.current !== code) return;
        setState({
          status: "error",
          key: collectErrorKey(err),
          text: apiErrorText(err, t, ""),
        });
      });
  }, [status, code, t, router]);

  const redirecting =
    state.status === "collected" && state.result.kind !== "person" && !!state.result.sponsor;
  return (
    <AuthFrame>
      <div className="contents" aria-live="polite">
        {status === "loading" ||
        (status === "authenticated" && (state.status === "collecting" || redirecting)) ? (
          <AuthLoading label={t("companyTagCollecting")} />
        ) : status === "unauthenticated" ? (
          <AuthCard
            title={t("companyTagSignInTitle")}
            description={t("companyTagSignInBody")}
            contentClassName="flex flex-col gap-3"
            footer={<p className="text-muted-foreground px-6 text-sm">{t("companyTagAppHint")}</p>}
          >
            <Button asChild className="w-full">
              <Link href={withReturnPath("/login", path)}>{t("signIn")}</Link>
            </Button>
          </AuthCard>
        ) : state.status === "collected" ? (
          <Collected result={state.result} />
        ) : state.status === "error" ? (
          <AuthCard
            title={t("companyTagNotCollected")}
            description={<span role="alert">{state.key ? t(state.key) : state.text}</span>}
          >
            <Button asChild variant="outline" className="w-full">
              <Link href="/people?tab=companies">{t("companyTagOpenDiary")}</Link>
            </Button>
          </AuthCard>
        ) : null}
      </div>
    </AuthFrame>
  );
}

function Collected({ result }: { result: ScanResult }) {
  const { t } = useLocale();
  if (result.kind === "person" || !result.sponsor) {
    return (
      <AuthCard title={t("companyTagSavedPerson", { name: result.person?.displayName ?? "" })}>
        <Button asChild className="w-full">
          <Link href="/people">{t("companyTagOpenDiary")}</Link>
        </Button>
      </AuthCard>
    );
  }
  return null;
}
