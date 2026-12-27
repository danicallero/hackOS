"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FilePdfIcon } from "@phosphor-icons/react/dist/csr/FilePdf";
import { type ReactNode, useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { Modal } from "@/components/common/modal";
import { IconButton } from "@/components/ui/icon-button";
import { LinkButton } from "@/components/ui/link-button";
import { overlayIconButtonClass } from "@/components/ui/overlay-guard";
import { Skeleton } from "@/components/ui/skeleton";
import { HoverHint } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";
import { apiAssetUrl } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";

type CvState =
  | { status: "loading" }
  | { status: "ready"; url: string; filename: string }
  | { status: "missing" }
  | { status: "error"; cause: unknown };

/**
 * The file name from a `content-disposition` header: the RFC 5987
 * `filename*` (UTF-8, percent-encoded) wins over the ASCII `filename`.
 */
export function dispositionFilename(header: string | null): string | null {
  if (!header) return null;
  const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (extended) {
    try {
      return decodeURIComponent(extended[1].trim());
    } catch {
      // A malformed encoding leaves the ASCII `filename` below to be used.
    }
  }
  const plain = /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/.exec(header);
  const name = (plain?.[1] ?? plain?.[2])?.trim();
  return name || null;
}

/**
 * #935. A blob, because the API is another origin and an iframe pointed at it would depend on
 * third-party cookies. Raw `fetch` because this needs the blob, the filename header and a distinct
 * 404.
 */
function useCvBlob(path: string, open: boolean, attempt: number): CvState {
  const [state, setState] = useState<CvState>({ status: "loading" });

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is a retry nonce that re-runs the read.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let url: string | null = null;
    setState({ status: "loading" });
    void (async () => {
      try {
        const res = await fetch(apiAssetUrl(path), {
          credentials: "include",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (res.status === 404) {
          setState({ status: "missing" });
          return;
        }
        if (!res.ok) {
          setState({ status: "error", cause: new ApiError(res.status, "cv_unavailable", "") });
          return;
        }
        const raw = await res.blob();
        if (controller.signal.aborted) return;
        // The route always serves a PDF; pinning the type makes the built-in viewer render it.
        const blob =
          raw.type === "application/pdf" ? raw : new Blob([raw], { type: "application/pdf" });
        url = URL.createObjectURL(blob);
        setState({
          status: "ready",
          url,
          filename: dispositionFilename(res.headers.get("content-disposition")) ?? "CV.pdf",
        });
      } catch (cause) {
        if (!controller.signal.aborted) setState({ status: "error", cause });
      }
    })();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, open, attempt]);

  return open ? state : { status: "loading" };
}

/** `navigator.pdfViewerEnabled` is false where PDFs cannot render inline. */
function inlinePdfSupported(): boolean {
  return typeof navigator === "undefined" || navigator.pdfViewerEnabled !== false;
}

/** #935 */
export function CvViewer({
  path,
  name,
  notFoundTitle,
  trigger,
}: {
  path: string;
  name: string;
  /** Copy for a 404; defaults to "Person not found" (hidden profile or unshared CV). */
  notFoundTitle?: string;
  trigger: ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const state = useCvBlob(path, open, attempt);
  const title = t("cvViewerTitle", { name });

  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      title={title}
      icon={FilePdfIcon}
      className="h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),72rem)] sm:max-w-none max-sm:h-dvh max-sm:max-h-none max-sm:w-screen max-sm:max-w-none max-sm:gap-3 max-sm:rounded-none max-sm:border-0 max-sm:p-4"
      headerActions={
        state.status === "missing" ? undefined : (
          <>
            {state.status === "ready" ? (
              <HoverHint text={t("downloadCv")}>
                <a
                  href={state.url}
                  download={state.filename}
                  className={overlayIconButtonClass}
                  aria-label={t("downloadCv")}
                >
                  <DownloadSimpleIcon aria-hidden="true" />
                </a>
              </HoverHint>
            ) : (
              <IconButton
                type="button"
                disabled
                variant="ghost"
                className="text-muted-foreground"
                label={t("downloadCv")}
              >
                <DownloadSimpleIcon aria-hidden="true" />
              </IconButton>
            )}
            <HoverHint text={t("openInNewTab")}>
              <a
                href={apiAssetUrl(path)}
                target="_blank"
                rel="noreferrer"
                className={overlayIconButtonClass}
                aria-label={t("openInNewTab")}
              >
                <ArrowSquareOutIcon aria-hidden="true" />
              </a>
            </HoverHint>
          </>
        )
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {state.status === "loading" ? (
          <div
            role="status"
            aria-busy="true"
            aria-label={t("loading")}
            className="bg-muted/40 flex min-h-0 flex-1 justify-center overflow-hidden rounded-frame border p-(--inset-surface) sm:p-(--inset-overlay)"
          >
            {/* One page outline, the shape the PDF will take. */}
            <Skeleton className="aspect-[1/1.414] h-full max-w-full rounded-control max-sm:h-auto max-sm:w-full max-sm:self-start" />
          </div>
        ) : state.status === "ready" ? (
          inlinePdfSupported() ? (
            <iframe
              src={state.url}
              title={title}
              className="min-h-0 w-full flex-1 rounded-frame border bg-background"
            />
          ) : (
            // Browsers without an inline PDF viewer (Chrome on Android) get the file itself.
            <EmptyState
              art="list"
              title={state.filename}
              className="flex-1"
              action={
                <LinkButton href={state.url} download={state.filename}>
                  <DownloadSimpleIcon aria-hidden="true" />
                  {t("downloadCv")}
                </LinkButton>
              }
            />
          )
        ) : state.status === "missing" ? (
          <EmptyState art="list" title={notFoundTitle ?? t("personNotFound")} className="flex-1" />
        ) : (
          <LoadFailure
            className="flex-1"
            title={t("couldNotLoadCv")}
            error={state.cause}
            onRetry={() => setAttempt((value) => value + 1)}
            retrying={false}
          />
        )}
      </div>
    </Modal>
  );
}
