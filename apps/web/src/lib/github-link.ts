"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export type GithubReturnTo = "account" | "public-profile" | "onboarding";

/** Leaves for GitHub; the API callback comes back to `returnTo` (H18). */
export async function openGithubLink(returnTo: GithubReturnTo, selectAccount = false) {
  const { url } = await api.post<{ url: string }>("/api/me/github/authorize", {
    returnTo,
    ...(selectAccount ? { selectAccount } : {}),
  });
  window.location.assign(url);
}

const RESULTS = {
  linked: "githubAccountLinked",
  cancelled: "githubLinkCancelled",
  failed: "githubLinkFailed",
} as const;

/** Reports the callback's `?github=` result once and drops it from the URL (R003). */
export function useGithubReturn() {
  const { t } = useLocale();
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("github");
    if (!result || !Object.hasOwn(RESULTS, result)) return;
    url.searchParams.delete("github");
    window.history.replaceState(null, "", url);
    const message = t(RESULTS[result as keyof typeof RESULTS]);
    if (result === "failed") toast.error(message, { compactTitle: "GitHub" });
    else toast.success(message, { compactTitle: "GitHub" });
  }, [t]);
}
