"use client";

// #1083: the page behind the QR and code printed on an attendance certificate.
// It shows the official document and the SHA-256 of its single stored copy, so a
// third party can check that the PDF they hold is that exact file.

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { AuthFrame } from "@/components/auth/auth-frame";
import { PdfCheck } from "@/components/certificates/pdf-check";
import { IconButton } from "@/components/common/icon-button";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { Button } from "@/components/ui/button";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

type State =
  | { kind: "loading" }
  | { kind: "valid" }
  | { kind: "revoked" }
  | { kind: "missing" }
  | { kind: "error" };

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
        // A malformed code (400) is as unknown as a missing one (404); an outage must
        // not read as a forgery, so anything else offers Retry.
        const unknown = isNotFoundError(err) || (err instanceof ApiError && err.status === 400);
        if (!cancelled) setState({ kind: unknown ? "missing" : "error" });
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
            {state.kind === "error" ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {t("retry")}
              </Button>
            ) : (
              <Button asChild variant="outline" className="w-full">
                <Link href="/verify">{t("certificateTryAnother")}</Link>
              </Button>
            )}
          </AuthCard>
        )}
      </AuthFrame>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <PublicTopBar />
      <main
        id="main-content"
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
                <Button
                  variant="ghost"
                  aria-expanded={showHash}
                  onClick={() => setShowHash((open) => !open)}
                >
                  SHA-256
                  <CaretDownIcon className={showHash ? "rotate-180" : undefined} />
                </Button>
                {editionName && <span className="font-medium">{editionName}</span>}
                {superseded && <span role="status">{t("certificateNewerVersion")}</span>}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <IconButton asChild variant="outline" label={t("certificateDownload")}>
                    <a href={`${API_URL}${endpoint}/pdf?download=1`}>
                      <DownloadSimpleIcon />
                    </a>
                  </IconButton>
                  <PdfCheck code={code} />
                </div>
              </div>
              {showHash && <code className="mt-2 block font-mono text-xs break-all">{sha256}</code>}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
