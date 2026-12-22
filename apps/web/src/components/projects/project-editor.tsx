"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { LinkifiedText } from "@/components/common/linkified-text";
import { OutcomePanel } from "@/components/common/outcome-panel";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { SaveStatus } from "@/components/common/save-status";
import { StatusBadge } from "@/components/common/status-badge";
import {
  type FieldValue,
  TemplateFieldControl,
  templateFieldId,
} from "@/components/common/template-field-control";
import { UserAvatar } from "@/components/common/user-avatar";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useProjectDraft } from "@/hooks/use-project-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { groupApplicationFields } from "@/lib/application-field-groups";
import { validateFieldOnBlur } from "@/lib/application-validation";
import { API_URL } from "@/lib/env";
import { pickText, useLocale } from "@/lib/i18n";
import { invalidateProjectReads, type NativeProject, nativeProjects } from "@/lib/native-projects";
import { projectsTitle } from "@/lib/nav";
import { projectCoverUrl } from "@/lib/project-assets";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { DeleteProjectAction } from "./delete-project-action";
import { GithubActivity } from "./github-activity";
import { GithubLink } from "./github-link";
import { ProjectChallenges } from "./project-challenges";
import { ProjectRecord, ProjectRecordHeader } from "./project-overview";
import { ProjectVideo } from "./project-video";

const UNDO_MS = 6_000;

export function ProjectEditor({
  project: initialProject,
  staff = false,
  reviewAction,
}: {
  project: NativeProject;
  staff?: boolean;
  reviewAction?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const { can, canAny } = useSessionContext();
  const [project, setProject] = useState(initialProject);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [repoUrl, setRepoUrl] = useState(initialProject.githubUrl ?? "");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [editing, setEditing] = useState(
    project.canEdit &&
      (searchParams.get("edit") === "1" ||
        (!staff &&
          Object.values(project.responses).every(
            (value) =>
              value == null || value === "" || (Array.isArray(value) && value.length === 0),
          ))),
  );
  const [selectedUser, setSelectedUser] = useState("");
  const [removeUser, setRemoveUser] = useState<number | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const draft = useProjectDraft(project, t, staff);
  const [name, setName] = useState(project.name);
  const [savedName, setSavedName] = useState(project.name);
  useUnsavedChangesGuard(draft.state !== "saved" || name.trim() !== savedName);
  const [timing, setTiming] = useState(project.presentationTimingPreference);
  const [status, setStatus] = useState(project.submissionStatus);
  const [email, setEmail] = useState("");
  const [members, setMembers] = useState(project.members);
  const [challenges, setChallenges] = useState(project.challenges);
  const [busy, setBusy] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  async function submit() {
    const errors: Record<string, string> = {};
    for (const field of project.template) {
      const message = validateFieldOnBlur(field, draft.values[field.key], t, language);
      if (message) errors[field.key] = message;
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      // The fields only render while editing: open them so the errors are visible.
      setEditing(true);
      const first = templateFieldId(Object.keys(errors)[0]);
      setTimeout(() => document.getElementById(first)?.focus());
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await draft.save())) return;
      const saved = await nativeProjects.submit(project.id);
      await reloadAfterTransition(saved.submissionStatus, false);
      setJustSubmitted(saved.submissionStatus === "submitted");
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveDraft")));
    } finally {
      setBusy(false);
    }
  }
  const latestSubmit = useRef(submit);
  latestSubmit.current = submit;
  /** Submission flags (edit, withdraw) flip server-side, so the working copy is read again. */
  async function reloadAfterTransition(
    nextStatus: NativeProject["submissionStatus"],
    nextEditing: boolean,
  ) {
    invalidateProjectReads(project.id);
    setStatus(nextStatus);
    setEditing(nextEditing);
    setProject(await api.get<NativeProject>(`/api/me/projects/${project.id}`));
  }
  // H20/H21: withdrawing is undone by submitting again inside the same window, so it asks nothing.
  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      await nativeProjects.withdrawSubmission(project.id);
      setJustSubmitted(false);
      await reloadAfterTransition("draft", true);
      toast.success(t("projectWithdrawDesc"), {
        compactTitle: t("toastWithdrawSubmission"),
        duration: UNDO_MS,
        action: { label: t("undo"), onClick: () => void latestSubmit.current() },
      });
    } catch (cause) {
      const message = apiErrorText(cause, t, t("couldNotSaveDraft"));
      setError(message);
      toast.error(message, t("toastWithdrawSubmission"));
    } finally {
      setBusy(false);
    }
  }
  async function returnToTeam() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/projects/${project.id}/unlock`, {
        reason: returnReason.trim(),
        decision: "unlock",
      });
      invalidateProjectReads(project.id);
      const fresh = await api.get<NativeProject>(`/api/repos/${project.id}`);
      setProject(fresh);
      setStatus(fresh.submissionStatus);
      setReturnReason("");
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveProject")));
    } finally {
      setReturnOpen(false);
      setBusy(false);
    }
  }
  async function saveRepoUrl() {
    const next = repoUrl.trim();
    if (next === (project.githubUrl ?? "")) return;
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/api/repos/${project.id}`, { githubUrl: next || null });
      invalidateProjectReads(project.id);
      setProject({ ...project, githubUrl: next || null });
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveProject")));
    } finally {
      setBusy(false);
    }
  }
  async function invite(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await nativeProjects.invite(project.id, email.trim());
      setEmail("");
      invalidateProjectReads(project.id);
      setMembers((await nativeProjects.get(project.id)).members);
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotLoadProject")));
    } finally {
      setBusy(false);
    }
  }
  async function saveName() {
    if (!project.canEdit || busy) return;
    const next = name.trim();
    if (!next) {
      // A blank name is never sent; restore the saved one so the guard does not block navigation.
      setName(savedName);
      setNameError(null);
      return;
    }
    if (next === savedName) {
      setName(next);
      return;
    }
    setBusy(true);
    setNameError(null);
    try {
      if (staff) await api.patch(`/api/repos/${project.id}`, { name: next });
      else await nativeProjects.update(project.id, { name: next });
      invalidateProjectReads(project.id);
      setSavedName(next);
      setName(next);
    } catch (cause) {
      // The edit stays dirty (guarded) so it is not silently lost; blurring again retries.
      setNameError(apiErrorText(cause, t, t("couldNotSaveProject")));
    } finally {
      setBusy(false);
    }
  }
  async function saveTiming(value: NativeProject["presentationTimingPreference"]) {
    setBusy(true);
    setError(null);
    try {
      if (staff)
        await api.patch(`/api/repos/${project.id}`, { presentationTimingPreference: value });
      else await nativeProjects.update(project.id, { presentationTimingPreference: value });
      invalidateProjectReads(project.id);
      setTiming(value);
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveProject")));
    } finally {
      setBusy(false);
    }
  }
  async function changeMember(removeId?: number) {
    setBusy(true);
    setError(null);
    try {
      if (removeId !== undefined) await api.delete(`/api/repos/${project.id}/members/${removeId}`);
      else await api.post(`/api/repos/${project.id}/members`, { userId: Number(selectedUser) });
      invalidateProjectReads(project.id);
      setMembers((await api.get<NativeProject>(`/api/repos/${project.id}`)).members);
      setSelectedUser("");
      setRemoveUser(null);
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveProject")));
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/api/me/projects/${project.id}/leave`);
      invalidateProjectReads(project.id);
      router.push("/my-project?view=all");
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotLeaveProject")));
      setBusy(false);
    }
  }
  const incomplete = project.template.filter((field) =>
    validateFieldOnBlur(field, draft.values[field.key], t, language),
  );
  const submitAction =
    !staff && !editing && project.canSubmit && status !== "submitted" ? (
      <Button
        loading={busy}
        disabled={busy || draft.state === "saving"}
        onClick={() => void submit()}
      >
        {t("projectSubmitCta")}
      </Button>
    ) : undefined;
  const editAction = project.canEdit ? (
    <Button
      variant={editing || submitAction ? "outline" : "default"}
      disabled={busy || draft.state === "saving"}
      onClick={async () => {
        if (editing && !(await draft.save())) return;
        setEditing((value) => !value);
      }}
    >
      {editing ? <EyeIcon aria-hidden="true" /> : <PencilSimpleIcon aria-hidden="true" />}
      {t(editing ? "viewProject" : "editProjectDetails")}
    </Button>
  ) : project.canWithdraw ? (
    <Button variant="outline" disabled={busy} loading={busy} onClick={() => void withdraw()}>
      {t("projectWithdrawCta")}
    </Button>
  ) : undefined;
  const returnAction = staff && status === "submitted" && can(CAPABILITIES.PROJECTS_EDIT) && (
    <Button
      variant="ghost"
      className="-ms-[calc(1.25rem+1px)]"
      disabled={busy}
      onClick={() => setReturnOpen(true)}
    >
      {t("projectReturnCta")}
    </Button>
  );
  const header = (
    <ProjectRecordHeader
      name={name || project.name}
      image={projectCoverUrl(project.files)}
      back={
        staff
          ? {
              href: "/projects",
              label: t(
                projectsTitle(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT)),
              ),
            }
          : { href: "/my-project?view=all", label: t("myProjects") }
      }
      state={
        <StatusBadge tone={status === "submitted" ? "success" : "neutral"}>
          {t(status === "submitted" ? "dataStatusSubmitted" : "dataStatusDraft")}
        </StatusBadge>
      }
      primaryAction={submitAction ?? editAction}
      secondaryActions={
        reviewAction || (submitAction && editAction) ? (
          <>
            {reviewAction}
            {submitAction && editAction}
          </>
        ) : undefined
      }
    />
  );
  const deleteAction = (
    <DeleteProjectAction
      project={{ ...project, name: name || project.name, members }}
      staff={staff}
      canManage={can(CAPABILITIES.PROJECTS_EDIT)}
      disabled={busy || draft.state === "saving"}
    >
      {returnAction}
    </DeleteProjectAction>
  );
  return (
    <>
      <AlertModal
        open={returnOpen}
        onOpenChange={setReturnOpen}
        title={t("projectReturnTitle")}
        description={t("projectReturnDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("projectReturnCta")}
        confirmDisabled={!returnReason.trim()}
        pending={busy}
        onConfirm={() => void returnToTeam()}
      >
        <Textarea
          aria-label={t("projectReturnReason")}
          value={returnReason}
          maxLength={1000}
          onChange={(event) => setReturnReason(event.target.value)}
        />
      </AlertModal>
      <AlertModal
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={t("leaveProjectTitle", { name: project.name })}
        destructive
        description={t("leaveProjectDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("leaveProjectCta")}
        pending={busy}
        onConfirm={() => void leave()}
      />
      <AlertModal
        open={removeUser !== null}
        onOpenChange={(open) => !open && setRemoveUser(null)}
        title={t("removeProjectMemberTitle", {
          name: members.find((member) => member.userId === removeUser)?.name ?? "",
        })}
        description={t("removeProjectMemberDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("remove")}
        destructive
        pending={busy}
        onConfirm={() => void changeMember(removeUser!)}
      />
      {editing ? (
        <PageLayout>
          {header}
          <div className="grid items-start gap-x-(--page-section-gap) gap-y-(--page-section-gap) lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
            <div className="min-w-0 space-y-(--page-section-gap)">
              <DetailsSection
                title={project.sections.length ? undefined : t("projectDetailsTitle")}
              >
                {draft.error && (
                  <ContextualError message={draft.error} onRetry={() => void draft.save()} />
                )}
                {error && <ContextualError message={error} />}
                <div className="space-y-(--page-section-gap)">
                  {project.canEdit && (
                    <div className="space-y-2">
                      <Label htmlFor="project-edit-name">{t("projectNameLabel")}</Label>
                      <Input
                        id="project-edit-name"
                        value={name}
                        maxLength={200}
                        disabled={busy}
                        aria-invalid={nameError ? true : undefined}
                        onChange={(event) => {
                          setName(event.target.value);
                          setNameError(null);
                        }}
                        onBlur={() => void saveName()}
                      />
                      {nameError && (
                        <ContextualError message={nameError} onRetry={() => void saveName()} />
                      )}
                    </div>
                  )}
                  {groupApplicationFields(project.template, project.sections).map(
                    (group, index) => (
                      <section
                        className="space-y-(--page-section-gap) border-t border-border/60 pt-(--page-section-gap) first:border-0 first:pt-0"
                        key={group.section?.key ?? index}
                      >
                        {group.section && (
                          <h2 className="type-section-title text-balance">
                            {pickText(group.section.title, language)}
                          </h2>
                        )}
                        {group.section?.description &&
                          pickText(group.section.description, language) && (
                            <LinkifiedText
                              text={pickText(group.section.description, language)}
                              className="block text-sm text-muted-foreground"
                            />
                          )}
                        {group.fields.map((field) => (
                          <div key={field.key} className="space-y-3">
                            <TemplateFieldControl
                              key={field.key}
                              field={field}
                              value={draft.values[field.key] as FieldValue}
                              onChange={(value) => {
                                draft.change(field.key, value);
                                setFieldErrors((previous) => {
                                  const next = { ...previous };
                                  delete next[field.key];
                                  return next;
                                });
                              }}
                              onBlur={(value) => {
                                const message = validateFieldOnBlur(field, value, t, language);
                                setFieldErrors((previous) => {
                                  const next = { ...previous };
                                  if (message) next[field.key] = message;
                                  else delete next[field.key];
                                  return next;
                                });
                              }}
                              disabled={!project.canEdit || busy}
                              lang={language}
                              error={fieldErrors[field.key]}
                              downloadUrl={
                                project.files?.find((file) => file.fieldKey === field.key)?.url
                                  ? new URL(
                                      project.files.find((file) => file.fieldKey === field.key)!
                                        .url,
                                      API_URL,
                                    ).toString()
                                  : undefined
                              }
                              uploadPath={`/api/me/projects/${project.id}/uploads?fieldKey=${encodeURIComponent(field.key)}`}
                              files={project.files}
                            />
                            {field.project_video && (
                              <ProjectVideo
                                value={draft.values[field.key]}
                                title={pickText(field.label, language)}
                              />
                            )}
                          </div>
                        ))}
                      </section>
                    ),
                  )}
                </div>
              </DetailsSection>
            </div>
            <div className="min-w-0 space-y-(--page-section-gap)">
              <div className="min-w-0 space-y-(--page-section-gap)">
                <PageSection
                  prominent
                  title={t("surfaceTeam")}
                  action={
                    !staff &&
                    members.filter((member) => member.status === "active").length > 1 &&
                    editing && (
                      <Button variant="outline" disabled={busy} onClick={() => setLeaveOpen(true)}>
                        {t("leaveProjectCta")}
                      </Button>
                    )
                  }
                >
                  <ul className="divide-y divide-border/60">
                    {members
                      .filter((member) => member.status !== "declined")
                      .map((member) => (
                        <li className="flex items-center gap-3 py-3" key={member.userId}>
                          {
                            <UserAvatar
                              userId={member.userId}
                              name={member.name ?? ""}
                              image={member.photoUrl}
                              className="size-8"
                              decorative
                            />
                          }
                          <span className="mr-auto min-w-0 flex-1 wrap-anywhere">
                            {member.name}
                          </span>
                          {staff && project.canEdit && editing && (
                            <Button
                              variant="ghost"
                              disabled={busy}
                              onClick={() => setRemoveUser(member.userId)}
                            >
                              {t("remove")}
                            </Button>
                          )}
                          {member.status === "invited" && (
                            <span className="text-muted-foreground text-sm">
                              {t("pendingInvitesTitle")}
                            </span>
                          )}
                        </li>
                      ))}
                  </ul>
                  {staff && project.canEdit && editing && (
                    <div className="mt-4 space-y-2">
                      <Label htmlFor="staff-project-member">{t("addMemberLabel")}</Label>
                      <UserPicker
                        id="staff-project-member"
                        value={selectedUser}
                        onChange={setSelectedUser}
                        minQueryLength={2}
                        search={async (q) =>
                          (
                            await api.get<{ users: UserOption[] }>(
                              "/api/projects/member-candidates",
                              {
                                query: { q },
                              },
                            )
                          ).users
                        }
                        disabled={busy}
                      />
                      <Button
                        variant="outline"
                        disabled={busy || !selectedUser}
                        onClick={() => void changeMember()}
                      >
                        {t("addMemberLabel")}
                      </Button>
                    </div>
                  )}
                  {!staff && editing && (project.canInvite ?? project.canEdit) && (
                    <form className="mt-4 space-y-2" onSubmit={invite}>
                      <Label htmlFor="invite-email">{t("email")}</Label>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          id="invite-email"
                          className="min-w-0 flex-1 basis-40"
                          type="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          required
                          disabled={busy}
                        />
                        <Button type="submit" variant="outline" disabled={busy}>
                          {t("inviteMemberCta")}
                        </Button>
                      </div>
                    </form>
                  )}
                </PageSection>
                {staff && project.canEdit && (
                  <div className="space-y-2">
                    <Label htmlFor="staff-project-repo">{t("projectGithubUrlField")}</Label>
                    <Input
                      id="staff-project-repo"
                      type="url"
                      value={repoUrl}
                      disabled={busy}
                      onChange={(event) => setRepoUrl(event.target.value)}
                      onBlur={() => void saveRepoUrl()}
                    />
                  </div>
                )}
                {!staff && project.isMember && (
                  <GithubLink
                    projectId={project.id}
                    variant="plain"
                    locked={status === "submitted"}
                  />
                )}
              </div>
              <ProjectChallenges
                project={{ ...project, challenges, canEdit: project.canEdit && editing }}
                onChange={setChallenges}
                staff={staff}
              >
                {editing && (
                  <div className="space-y-2">
                    <Label htmlFor="project-timing">{t("workGroupTiming")}</Label>
                    <Select
                      value={timing}
                      onValueChange={(value) =>
                        void saveTiming(value as NativeProject["presentationTimingPreference"])
                      }
                      disabled={busy || !project.canEdit}
                    >
                      <SelectTrigger id="project-timing" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="no_preference">{t("workGroupTimingNone")}</SelectItem>
                        <SelectItem value="early">{t("workGroupTimingEarly")}</SelectItem>
                        <SelectItem value="middle">{t("workGroupTimingMiddle")}</SelectItem>
                        <SelectItem value="late">{t("workGroupTimingLate")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </ProjectChallenges>
            </div>
            <div
              className="form-action-footer flex flex-wrap items-center justify-end gap-2 border-t border-border/60 lg:col-span-2"
              data-surface="plain"
            >
              <SaveStatus
                state={draft.state}
                showIcon={draft.state !== "saving"}
                className="mr-auto max-sm:w-full"
              />
              <Button
                variant="outline"
                disabled={!project.canEdit || busy || draft.state === "saving"}
                onClick={() => void draft.save()}
              >
                {t("saveDraft")}
              </Button>
              {!staff && (
                <Button
                  loading={busy}
                  disabled={
                    !(project.canSubmit ?? project.canEdit) || busy || draft.state === "saving"
                  }
                  onClick={() => void submit()}
                >
                  {t("projectSubmitCta")}
                </Button>
              )}
            </div>
          </div>
          {deleteAction}
        </PageLayout>
      ) : (
        <ProjectRecord
          showQueue
          header={header}
          asideExtra={
            !staff && project.isMember ? (
              <GithubLink projectId={project.id} variant="aside" locked={status === "submitted"} />
            ) : staff && can(CAPABILITIES.PROJECTS_READ) ? (
              <GithubActivity projectId={project.id} />
            ) : null
          }
          footer={deleteAction}
          review={
            staff && (incomplete.length > 0 || status === "draft") ? (
              <PageSection prominent title={t("projectReviewTitle")}>
                {status === "draft" && (
                  <p className="mb-3 text-sm text-muted-foreground">{t("projectIneligible")}</p>
                )}
                <ul className="space-y-2">
                  {incomplete.map((field) => (
                    <li key={field.key} className="flex flex-wrap justify-between gap-2 text-sm">
                      <span>{pickText(field.label, language)}</span>
                      <span className="text-muted-foreground">
                        {validateFieldOnBlur(field, draft.values[field.key], t, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              </PageSection>
            ) : justSubmitted ? (
              <OutcomePanel title={t("projectSubmittedTitle")} />
            ) : undefined
          }
          project={{
            ...project,
            name,
            submissionStatus: status,
            responses: draft.values,
            members,
            challenges,
          }}
        />
      )}
    </>
  );
}

/** The form's own sections carry their titles; without any, one heading names the fields. */
function DetailsSection({ title, children }: { title?: string; children: React.ReactNode }) {
  const body = <div className="space-y-(--space-within-section)">{children}</div>;
  return title ? (
    <PageSection prominent title={title}>
      {body}
    </PageSection>
  ) : (
    body
  );
}
