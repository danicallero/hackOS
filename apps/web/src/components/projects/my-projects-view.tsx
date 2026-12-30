"use client";

import { projectCreationHold } from "@hackos/shared/event-dates";
import { FolderIcon } from "@phosphor-icons/react/dist/csr/Folder";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { ProjectsSectionHeader } from "@/components/common/section-navigation";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { ProjectListRow } from "@/components/projects/project-list-row";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import {
  fetchMyProjects,
  invalidateProjectReads,
  MY_PROJECTS_KEY,
  nativeProjects,
} from "@/lib/native-projects";
import { fetchPublicEvent, PUBLIC_EVENT_KEY } from "@/lib/public-content";
import { useSessionContext } from "@/lib/session";

/** H19: why creating is not offered, in the words the event's own dates support. */
function useCreationHoldText(held: boolean): string | null {
  const { t, language } = useLocale();
  const { me } = useSessionContext();
  // The dates describe the current edition only.
  const enabled = held && me?.edition?.isCurrent !== false;
  const { data, error } = useServerResource(PUBLIC_EVENT_KEY, fetchPublicEvent, { enabled });
  if (!held || (enabled && !data && !error)) return null;
  const hold = projectCreationHold(enabled ? data : null);
  if (hold.reason === "closed") return t("projectCreationClosed");
  if (hold.reason === "unavailable") return t("projectCreationUnavailable");
  return t("projectCreationOpensOn", {
    date: formatEventDate(hold.opensAt, language, "dateTime"),
  });
}

export function MyProjectsView() {
  const { t } = useLocale();
  const router = useRouter();
  const { isPureApplicant } = useSessionContext();
  const {
    data,
    error: loadError,
    reload,
  } = useServerResource(MY_PROJECTS_KEY, fetchMyProjects, {
    enabled: !isPureApplicant,
  });
  // The page of the only project, unless the person asked for the list.
  const onlyProject =
    data?.projects.length === 1 &&
    data.invites.length === 0 &&
    new URLSearchParams(window.location.search).get("view") !== "all"
      ? data.projects[0].id
      : null;
  const projects = onlyProject === null ? (data?.projects ?? null) : null;
  const invites = data?.invites ?? [];
  const canCreate = data?.canCreate ?? false;
  const creationHold = useCreationHoldText(projects?.length === 0 && !canCreate);
  const [actionError, setActionError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [nameMissing, setNameMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Direct visits only: the navigation already opens the gallery for pure applicants.
  useEffect(() => {
    if (isPureApplicant) router.replace("/gallery");
  }, [isPureApplicant, router]);
  useEffect(() => {
    if (onlyProject !== null) router.replace(`/my-project/${onlyProject}`);
  }, [onlyProject, router]);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setNameMissing(true);
      document.getElementById("project-name")?.focus();
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const project = await nativeProjects.create(name.trim());
      invalidateProjectReads(project.id);
      router.push(`/my-project/${project.id}`);
    } catch (cause) {
      setActionError(apiErrorText(cause, t, t("couldNotSaveProject")));
    } finally {
      setBusy(false);
    }
  }
  async function respond(id: number, action: "accept" | "decline") {
    setBusy(true);
    setActionError(null);
    try {
      await nativeProjects.respond(id, action);
      void reload();
    } catch (cause) {
      setActionError(apiErrorText(cause, t, t("couldNotLoadProject")));
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageLayout>
      <ProjectsSectionHeader
        primaryAction={
          canCreate ? (
            <Button onClick={() => setOpen(true)}>
              <PlusIcon aria-hidden="true" />
              {t("createMyProjectCta")}
            </Button>
          ) : undefined
        }
      />
      {actionError && <ContextualError message={actionError} />}
      {!projects && loadError != null && (
        <LoadFailure title={t("couldNotLoadProjects")} error={loadError} onRetry={reload} />
      )}
      {!projects && !loadError && (
        <SkeletonRegion>
          <SkeletonRows rows={2} meta />
        </SkeletonRegion>
      )}
      {invites.length > 0 && (
        <PageSection prominent title={t("pendingInvitesTitle")}>
          <ul className="divide-y divide-border">
            {invites.map((invite) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={invite.id}
              >
                <span>{invite.name}</span>
                <div className="flex gap-2">
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => void respond(invite.projectId, "accept")}
                  >
                    {t("toastAcceptInvite")}
                    <span className="sr-only">: {invite.name}</span>
                  </Button>
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => void respond(invite.projectId, "decline")}
                  >
                    {t("toastDeclineInvite")}
                    <span className="sr-only">: {invite.name}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </PageSection>
      )}
      {projects?.length === 0 && (
        <EmptyState
          art="build"
          title={t("myProjectsEmptyTitle")}
          description={creationHold || undefined}
        />
      )}
      {projects && projects.length > 0 && (
        <div className="space-y-2">
          {projects.map((project) => (
            <ProjectListRow key={project.id} project={project} href={`/my-project/${project.id}`} />
          ))}
        </div>
      )}
      <SidePanelEditor
        icon={FolderIcon}
        open={open}
        pending={busy}
        onOpenChange={setOpen}
        title={t("createMyProjectCta")}
        footer={
          <Button type="submit" form="create-project" loading={busy}>
            {t("createMyProjectCta")}
          </Button>
        }
      >
        <form id="create-project" onSubmit={create} className="space-y-2" noValidate>
          <Label htmlFor="project-name" required>
            {t("projectNameLabel")}
          </Label>
          <Input
            id="project-name"
            value={name}
            maxLength={200}
            onChange={(event) => {
              setName(event.target.value);
              setNameMissing(false);
            }}
            required
            disabled={busy}
            aria-invalid={nameMissing}
            aria-describedby={nameMissing ? "project-name-error" : undefined}
          />
          {nameMissing && <FieldError id="project-name-error">{t("fieldRequired")}</FieldError>}
        </form>
        {actionError && <ContextualError message={actionError} />}
      </SidePanelEditor>
    </PageLayout>
  );
}
