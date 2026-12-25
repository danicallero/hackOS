"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { GithubLogoIcon } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { ProjectAsideBlock } from "./project-aside-block";

interface Status {
  configured: boolean;
  link: { fullName: string; isPrivate: boolean } | null;
}
interface Candidate {
  installationId: number;
  id: number;
  fullName: string;
  isPrivate: boolean;
}

export function GithubLink({
  projectId,
  variant,
  locked = false,
}: {
  projectId: number;
  variant?: "plain" | "aside";
  /** A submitted project keeps its repository until it is withdrawn or returned. */
  locked?: boolean;
}) {
  const { t } = useLocale();
  const base = `/api/me/projects/${projectId}/github`;
  const status = useServerResource(["project-github", projectId], (signal) =>
    api.get<Status>(base, { signal }),
  );
  const repos = useServerResource(
    ["project-github-repos", projectId],
    (signal) => api.get<{ repos: Candidate[] }>(`${base}/repos`, { signal }),
    { enabled: status.data?.configured === true && !status.data.link },
  );
  const [choice, setChoice] = useState("");
  const [choiceMissing, setChoiceMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!status.data?.configured) return null;
  const link = status.data.link;
  if (locked && !link) return null;

  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (success) toast.success(success, { compactTitle: "GitHub" });
      void status.reload();
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotLoadProject")));
    } finally {
      setBusy(false);
    }
  }

  const install = (authorize = false) =>
    run(async () => {
      const { url } = await api.post<{ url: string }>(
        `${base}/install`,
        authorize ? { authorize } : {},
      );
      window.location.assign(url);
    });

  const body = (
    <>
      {(error ?? (repos.error ? apiErrorText(repos.error, t, t("couldNotLoadProject")) : null)) && (
        <ContextualError
          message={error ?? apiErrorText(repos.error, t, t("couldNotLoadProject"))}
        />
      )}
      {link ? (
        <div className="list-row flex items-center justify-between gap-3 rounded-control">
          <a
            className="row-target group flex min-h-10 min-w-0 flex-1 items-center gap-2 py-2 type-row-title"
            href={`https://github.com/${link.fullName}`}
            target="_blank"
            rel="noreferrer"
          >
            <GithubLogoIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{link.fullName}</span>
            <ArrowSquareOutIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
            />
            <NewTabNote />
          </a>
          {!locked && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api.delete(base);
                  // The App stays installed: re-read what it can access instead of reusing a stale list.
                  void repos.reload();
                }, t("githubRepoUnlinked"))
              }
            >
              {t("githubUnlinkRepository")}
            </Button>
          )}
        </div>
      ) : repos.data && repos.data.repos.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <EntityCombobox
              className="min-w-0 flex-1"
              options={repos.data.repos}
              value={choice}
              onChange={(id) => {
                setChoice(id);
                setChoiceMissing(false);
              }}
              getId={(repo) => repo.id}
              getLabel={(repo) => repo.fullName}
              placeholder={t("githubChooseRepo")}
              aria-required
              aria-invalid={choiceMissing || undefined}
              aria-describedby={choiceMissing ? "github-repo-error" : undefined}
            />
            <Button
              disabled={busy}
              onClick={() => {
                if (!choice) return setChoiceMissing(true);
                void run(
                  () => api.put(`${base}/repo`, { githubRepoId: Number(choice) }),
                  t("githubRepoLinked"),
                );
              }}
            >
              {t("githubConfirmLink")}
            </Button>
          </div>
          {choiceMissing && <FieldError id="github-repo-error">{t("githubChooseRepo")}</FieldError>}
          <Button variant="outline" disabled={busy} onClick={() => install()}>
            {t("githubShareMoreRepos")}
          </Button>
        </div>
      ) : (
        <Button variant="outline" disabled={busy || repos.loading} onClick={() => install(true)}>
          <GithubLogoIcon aria-hidden="true" className="size-4" />
          {t("githubLinkRepo")}
        </Button>
      )}
    </>
  );
  return variant === "aside" ? (
    <ProjectAsideBlock title="GitHub">{body}</ProjectAsideBlock>
  ) : (
    <PageSection prominent title="GitHub">
      {body}
    </PageSection>
  );
}
