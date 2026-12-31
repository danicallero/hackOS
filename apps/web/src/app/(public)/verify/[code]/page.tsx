"use client";

// #1083: shows the SHA-256 of the single stored copy so a third party can check their PDF is that
// file.

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { AuthFrame } from "@/components/auth/auth-frame";
import { PdfCheck } from "@/components/certificates/pdf-check";
import { DisclosureButton, DisclosureRegion } from "@/components/common/disclosure-button";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { Button } from "@/components/ui/button";
import { LinkButton, LinkIconButton } from "@/components/ui/link-button";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { canRetry } from "@/lib/api-error-text";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { MAIN_CONTENT_ID } from "@/lib/main-content";

type State =
  | { kind: "loading" }
  | { kind: "valid" }
  | { kind: "revoked" }
  | { kind: "missing" }
  | { kind: "error"; cause: unknown };

export default function VerifyCertificatePage() {
  const { t } = useLocale();
  const { code } = useParams<{ code: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [sha256, setSha256] = useState<string | null>(null);
  const [superseded, setSuperseded] = useState(false);
  const [editionName, setEditionName] = useState<string | null>(null);
  const [showHash, setShowHash] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const endpoint = `/api/public/certificates/${encodeURIComponent(code)}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the lookup on Retry.
  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    setEditionName(null);
    api
      .get<{
        status: "valid" | "revoked";
        sha256: string | null;
        supersededAt: string | null;
        edition?: { eventKey: string; name: string };
      }>(endpoint)
      .then((data) => {
        if (cancelled) return;
        setEditionName(data.edition?.name ?? null);
        setSha256(data.sha256);
        setSuperseded(data.supersededAt !== null);
        setState({ kind: data.status });
      })
      .catch((err) => {
        // A malformed code is as unknown as a missing one; an outage must not read as a forgery.
        const unknown = isNotFoundError(err) || (err instanceof ApiError && err.status === 400);
        if (!cancelled) setState(unknown ? { kind: "missing" } : { kind: "error", cause: err });
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint, attempt]);

  if (state.kind !== "valid") {
    return (
      <AuthFrame access>
        {state.kind === "loading" ? (
          <AuthLoading />
        ) : (
          <AuthCard
            title={t("certificateVerifyTitle")}
            description={
              <span role={state.kind === "error" ? "alert" : "status"}>
                {state.kind === "revoked"
                  ? t("certificateStatusRevoked")
                  : state.kind === "error"
                    ? t("couldNotLoadCertificates")
                    : t("certificateNotFound")}
              </span>
            }
          >
            {state.kind === "error" && canRetry(state.cause) ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {t("retry")}
              </Button>
            ) : (
              <LinkButton variant="outline" className="w-full" href="/verify">
                {t("certificateTryAnother")}
              </LinkButton>
            )}
          </AuthCard>
        )}
      </AuthFrame>
    );
  }

  return (
    <div className="flex frame-window flex-col">
      <PublicTopBar />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="outline-none bg-muted/40 relative min-h-0 flex-1"
      >
        <h1 className="sr-only">{t("certificateVerifyTitle")}</h1>
        <div className="flex size-full flex-col">
          <iframe
            title={t("certificateVerifyTitle")}
            src={`${API_URL}${endpoint}/pdf`}
            className="min-h-0 flex-1 border-0"
          />
          {sha256 && (
            <div className="bg-background shrink-0 border-t px-4 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <DisclosureButton
                  open={showHash}
                  controls="certificate-hash"
                  onOpenChange={setShowHash}
                >
                  {t("certificateShowHash")}
                </DisclosureButton>
                {editionName && <span className="font-medium">{editionName}</span>}
                {superseded && <span role="status">{t("certificateNewerVersion")}</span>}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <LinkIconButton
                    variant="outline"
                    label={t("certificateDownloadThis")}
                    href={`${API_URL}${endpoint}/pdf?download=1`}
                  >
                    <DownloadSimpleIcon />
                  </LinkIconButton>
                  <PdfCheck code={code} />
                </div>
              </div>
              <DisclosureRegion id="certificate-hash" open={showHash} className="pt-2">
                <code className="block font-mono text-xs break-all">{sha256}</code>
              </DisclosureRegion>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
