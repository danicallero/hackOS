import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActionButton, InfoRow, Separator } from "@/components/native-ui";
import { PageSection } from "@/components/page-section";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialGlyph } from "@/components/social-glyph";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import type { GithubStatus } from "@/lib/github";
import { useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { colors, space } from "@/theme";

const openUrl = (url: string) => void WebBrowser.openBrowserAsync(url);
const displayUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

/** H18 */
export function ProjectRepoRow({ url }: { url: string }) {
  return (
    <PageSection flush title="GitHub">
      <InfoRow
        leading={<SocialGlyph kind="github" size={22} color={colors.label as string} />}
        label={displayUrl(url)}
        onPress={() => openUrl(url)}
      />
    </PageSection>
  );
}

/** H18: hidden when the GitHub App is not configured. */
export function ProjectGithubLink({
  projectId,
  repoUrl,
  locked,
}: {
  projectId: number;
  repoUrl?: string | null;
  /** A submitted project keeps its repository until it is withdrawn or returned. */
  locked: boolean;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const base = `/api/me/projects/${projectId}/github`;
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await apiFetch<GithubStatus>(base));
      setError(null);
    } catch (cause) {
      setError(toError(cause));
    }
  }, [base]);
  // The repository sheet links and closes: refresh when returning to the editor.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function unlink() {
    if (busy) return;
    setBusy(true);
    try {
      await apiMutation(base, undefined, "DELETE");
      await load();
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("changesNotSaved")), () => void unlink());
    } finally {
      setBusy(false);
    }
  }

  if (!status?.configured)
    return error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null;
  const { link } = status;
  if (locked && !link) return repoUrl ? <ProjectRepoRow url={repoUrl} /> : null;
  return (
    <PageSection flush title="GitHub">
      {link ? (
        <>
          <InfoRow
            leading={<SocialGlyph kind="github" size={22} color={colors.label as string} />}
            label={link.fullName}
            onPress={() => openUrl(`https://github.com/${link.fullName}`)}
          />
          {locked ? null : (
            <>
              <Separator trailingInset={space.lg} />
              <ActionButton
                label={t("githubUnlinkRepo")}
                destructive
                disabled={busy}
                busy={busy}
                onPress={() => void unlink()}
              />
            </>
          )}
        </>
      ) : (
        <>
          {repoUrl ? (
            <>
              <InfoRow symbol="link" label={displayUrl(repoUrl)} onPress={() => openUrl(repoUrl)} />
              <Separator trailingInset={space.lg} />
            </>
          ) : null}
          <InfoRow
            symbol="plus.circle.fill"
            symbolColor={colors.accent}
            label={t("githubLinkRepo")}
            onPress={() =>
              router.push({ pathname: "/projects/github", params: { id: String(projectId) } })
            }
          />
        </>
      )}
      {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
    </PageSection>
  );
}
