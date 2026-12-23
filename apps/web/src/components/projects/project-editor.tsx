"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { isSimpleEmail } from "@hackos/shared/forms";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { Celebration } from "@/components/common/celebration";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { DraftSubmitBar } from "@/components/common/draft-submit-bar";
import { FormColumns, SectionProgress } from "@/components/common/form-columns";
import { LinkifiedText } from "@/components/common/linkified-text";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import {
  type FieldValue,
  TemplateFieldControl,
  templateFieldId,
} from "@/components/common/template-field-control";
import { UserAvatar } from "@/components/common/user-avatar";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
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
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { type MessageKey, pickText, useLocale } from "@/lib/i18n";
import { invalidateProjectReads, type NativeProject, nativeProjects } from "@/lib/native-projects";
import { projectsTitle } from "@/lib/nav";
import { projectCoverUrl } from "@/lib/project-assets";
import { requiredProgress } from "@/lib/required-answers";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { DeleteProjectAction } from "./delete-project-action";
import { GithubActivity } from "./github-activity";
import { GithubLink } from "./github-link";
import { MyQueue } from "./my-queue";
import { ProjectChallenges } from "./project-challenges";
import { ProjectRecord, ProjectRecordHeader } from "./project-overview";
import { ProjectStatus } from "./project-status";
import { ProjectVideo } from "./project-video";

const RETURN_REASON_MAX = 1000;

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
  const [reasonMissing, setReasonMissing] = useState(false);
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
  const [userMissing, setUserMissing] = useState(false);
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
  const [nameMissing, setNameMissing] = useState(false);
  const [emailError, setEmailError] = useState<MessageKey | null>(null);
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
      await reloadAfterTransition("draft", true);
      toast.success(t("projectWithdrawDesc"), {
        compactTitle: t("toastWithdrawSubmission"),
        undo: () => void latestSubmit.current(),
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
    if (!returnReason.trim() || overLimit(returnReason, RETURN_REASON_MAX)) {
      setReasonMissing(!returnReason.trim());
      document.getElementById("project-return-reason")?.focus();
      return;
    }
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
  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSimpleEmail(email.trim())) {
      setEmailError(email.trim() ? "invalidEmail" : "fieldRequired");
      focusFirstInvalid(event.currentTarget);
      return;
    }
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
      setNameError(null);
      setNameMissing(true);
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
      variant="outline"
      disabled={busy}
      onClick={() => {
        setReasonMissing(false);
        setReturnOpen(true);
      }}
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
  const progress = requiredProgress(project.template, draft.values);
  const statusPanel = (
    // Remounted when the celebration leaves, so the boat still sails for whoever just submitted.
    <ProjectStatus
      key={`${status}-${justSubmitted}`}
      status={status}
      submittedAt={project.submittedAt}
      progress={progress}
    />
  );
  const groups = groupApplicationFields(project.template, project.sections).map((group, index) => ({
    ...group,
    anchor: `project-section-${index}`,
    title: group.section
      ? pickText(group.section.title, language)
      : index === 0
        ? t("projectDetailsTitle")
        : null,
  }));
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
        pending={busy}
        onConfirm={() => void returnToTeam()}
      >
        <Label htmlFor="project-return-reason" required>
          {t("projectReturnReason")}
        </Label>
        <Textarea
          id="project-return-reason"
          aria-required
          value={returnReason}
          onChange={(event) => {
            setReturnReason(event.target.value);
            setReasonMissing(false);
          }}
          aria-invalid={reasonMissing || overLimit(returnReason, RETURN_REASON_MAX)}
          aria-describedby={`project-return-reason-count${reasonMissing ? " project-return-reason-error" : ""}`}
        />
        <CharacterCount
          id="project-return-reason-count"
          value={returnReason}
          max={RETURN_REASON_MAX}
        />
        {reasonMissing && (
          <FieldError id="project-return-reason-error">
            {t("projectReturnReasonMissing")}
          </FieldError>
        )}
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
          <FormColumns
            aside={
              project.isMember ? (
                <MyQueue projectId={project.id}>{statusPanel}</MyQueue>
              ) : (
                statusPanel
              )
            }
            index={[
              ...groups.flatMap(({ anchor, title, fields }) =>
                title
                  ? [
                      {
                        anchor,
                        title,
                        indicator: (
                          <SectionProgress
                            {...requiredProgress(fields, draft.values)}
                            invalid={fields.some((field) => fieldErrors[field.key])}
                          />
                        ),
                      },
                    ]
                  : [],
              ),
              { anchor: "project-team", title: t("surfaceTeam") },
              { anchor: "project-challenges", title: t("challenges") },
            ]}
          >
            {draft.error && <ContextualError message={draft.error} onRetry={() => draft.save()} />}
            {error && <ContextualError message={error} />}
            {project.canEdit && (
              <div className="space-y-2">
                <Label htmlFor="project-edit-name" required>
                  {t("projectNameLabel")}
                </Label>
                <Input
                  id="project-edit-name"
                  aria-required
                  value={name}
                  maxLength={200}
                  disabled={busy}
                  aria-invalid={nameError || nameMissing ? true : undefined}
                  aria-describedby={nameMissing ? "project-edit-name-error" : undefined}
                  onChange={(event) => {
                    setName(event.target.value);
                    setNameError(null);
                    setNameMissing(false);
                  }}
                  onBlur={() => void saveName()}
                />
                {nameMissing && (
                  <FieldError id="project-edit-name-error">{t("fieldRequired")}</FieldError>
                )}
                {nameError && <ContextualError message={nameError} onRetry={() => saveName()} />}
              </div>
            )}
            {groups.map(({ section, fields, anchor, title }) => {
              const description = section?.description && pickText(section.description, language);
              const body = (
                <div key={anchor} className="space-y-4 pt-2 pb-4">
                  {description && (
                    <LinkifiedText
                      text={description}
                      className="block text-sm text-muted-foreground text-pretty"
                    />
                  )}
                  {fields.map((field) => (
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
                                project.files.find((file) => file.fieldKey === field.key)!.url,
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
                </div>
              );
              return title ? (
                <PageSection key={anchor} prominent title={title} anchor={anchor}>
                  {body}
                </PageSection>
              ) : (
                <div key={anchor} className="border-t pt-2">
                  {body}
                </div>
              );
            })}
            <PageSection
              prominent
              title={t("surfaceTeam")}
              anchor="project-team"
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
                          name={memberName(member)}
                          image={member.photoUrl}
                          className="size-8"
                          decorative
                        />
                      }
                      <span className="mr-auto min-w-0 flex-1 wrap-anywhere">
                        {memberName(member)}
                      </span>
                      {staff && project.canEdit && editing && (
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setRemoveUser(member.userId)}
                        >
                          {t("remove")}
                          <span className="sr-only">: {memberName(member)}</span>
                        </Button>
                      )}
                      {member.status === "invited" && (
                        <span className="text-muted-foreground text-sm">
                          {t("projectMemberInvited")}
                        </span>
                      )}
                    </li>
                  ))}
              </ul>
              {staff && project.canEdit && editing && (
                <div className="mt-4 space-y-2">
                  <Label htmlFor="staff-project-member" required>
                    {t("addMemberLabel")}
                  </Label>
                  <UserPicker
                    id="staff-project-member"
                    value={selectedUser}
                    onChange={(id) => {
                      setSelectedUser(id);
                      setUserMissing(false);
                    }}
                    aria-required
                    aria-invalid={userMissing}
                    aria-describedby={userMissing ? "staff-project-member-error" : undefined}
                    minQueryLength={2}
                    search={async (q) =>
                      (
                        await api.get<{ users: UserOption[] }>("/api/projects/member-candidates", {
                          query: { q },
                        })
                      ).users
                    }
                    disabled={busy}
                  />
                  {userMissing && (
                    <FieldError id="staff-project-member-error">{t("fieldRequired")}</FieldError>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => (selectedUser ? void changeMember() : setUserMissing(true))}
                  >
                    {t("addMemberLabel")}
                  </Button>
                </div>
              )}
              {!staff && editing && (project.canInvite ?? project.canEdit) && (
                <form className="mt-4 space-y-2" onSubmit={invite} noValidate>
                  <Label htmlFor="invite-email" required>
                    {t("email")}
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="invite-email"
                      className="min-w-0 flex-1 basis-40"
                      type="email"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        setEmailError(null);
                      }}
                      required
                      aria-invalid={emailError !== null}
                      aria-describedby={emailError ? "invite-email-error" : undefined}
                      disabled={busy}
                    />
                    <Button type="submit" variant="outline" disabled={busy}>
                      {t("inviteMemberCta")}
                    </Button>
                  </div>
                  {emailError && <FieldError id="invite-email-error">{t(emailError)}</FieldError>}
                </form>
              )}
            </PageSection>
            <ProjectChallenges
              project={{ ...project, challenges, canEdit: project.canEdit && editing }}
              onChange={setChallenges}
              staff={staff}
              anchor="project-challenges"
            >
              {editing && (
                <div className="space-y-2 pt-3">
                  <Label htmlFor="project-timing" required>
                    {t("workGroupTiming")}
                  </Label>
                  <Select
                    value={timing}
                    onValueChange={(value) =>
                      void saveTiming(value as NativeProject["presentationTimingPreference"])
                    }
                    disabled={busy || !project.canEdit}
                  >
                    <SelectTrigger id="project-timing" aria-required className="w-full">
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
              <GithubLink projectId={project.id} variant="plain" locked={status === "submitted"} />
            )}
          </FormColumns>
          <DraftSubmitBar
            saveState={draft.state}
            saving={false}
            submitting={busy}
            disabled={!project.canEdit || draft.state === "saving"}
            canSubmit={project.canSubmit ?? project.canEdit}
            progress={progress}
            submitLabel={t("projectSubmitCta")}
            onSave={() => void draft.save()}
            onSubmit={staff ? undefined : () => void submit()}
          />
          {deleteAction}
        </PageLayout>
      ) : (
        <ProjectRecord
          showQueue
          header={header}
          status={statusPanel}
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
      {justSubmitted && (
        <Celebration
          art="ship"
          title={t("projectSubmittedTitle")}
          onDone={() => setJustSubmitted(false)}
        />
      )}
    </>
  );
}

function memberName(member: NativeProject["members"][number]) {
  return `${member.name ?? ""} ${member.surname ?? ""}`.trim();
}
