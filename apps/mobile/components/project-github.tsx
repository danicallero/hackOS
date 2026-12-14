import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActionButton, Separator } from "@/components/native-ui";
import { NavRow, OpenSection } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialGlyph } from "@/components/social-glyph";
import { apiFetch } from "@/lib/api";
import type { GithubStatus } from "@/lib/github";
import { useLocale } from "@/lib/i18n";
import { isTransientError } from "@/lib/offline-error";
import { projectMutation } from "@/lib/projects";
import { colors } from "@/theme";

const openUrl = (url: string) => void WebBrowser.openBrowserAsync(url);
const displayUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

/** H18: the project's repository as a link, for viewers who cannot manage it. */
export function ProjectRepoRow({ url }: { url: string }) {
  return (
    <OpenSection title="GitHub">
      <NavRow
        icon="link"
        leading={<SocialGlyph kind="github" size={22} color={colors.label as string} />}
        title={displayUrl(url)}
        onPress={() => openUrl(url)}
      />
    </OpenSection>
  );
}

/**
 * H18: links the project to one GitHub repository (private included) through
 * the GitHub App, or unlinks it. Choosing the repository happens in the
 * `/projects/github` sheet. Hidden when the App is not configured.
 */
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
      setError(cause as Error);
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
    setError(null);
    try {
      await projectMutation(base, "DELETE");
      await load();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }

  if (!status?.configured)
    return error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null;
  const { link } = status;
  if (locked && !link) return repoUrl ? <ProjectRepoRow url={repoUrl} /> : null;
  return (
    <OpenSection title="GitHub">
      {link ? (
        <>
          <NavRow
            icon="link"
            leading={<SocialGlyph kind="github" size={22} color={colors.label as string} />}
            title={link.fullName}
            onPress={() => openUrl(`https://github.com/${link.fullName}`)}
          />
          {locked ? null : (
            <>
              <Separator />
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
              <NavRow icon="link" title={displayUrl(repoUrl)} onPress={() => openUrl(repoUrl)} />
              <Separator />
            </>
          ) : null}
          <NavRow
            icon="plus.circle.fill"
            title={t("githubLinkRepo")}
            onPress={() =>
              router.push({ pathname: "/projects/github", params: { id: String(projectId) } })
            }
          />
        </>
      )}
      {error ? (
        <RequestFeedback
          error={error}
          onRetry={isTransientError(error) ? () => void load() : undefined}
        />
      ) : null}
    </OpenSection>
  );
}
