import type { FormSection, TemplateField } from "@/lib/applications";
import { api } from "./api";
import { invalidateServerState } from "./server-state";

/** H16–H21: one native project and the applications form contract. */
export interface NativeProject {
  id: number;
  evaluation?: ProjectEvaluation;
  /** The edition the project belongs to (links to past editions stay valid). */
  edition?: { eventKey: string; name: string };
  canEdit: boolean;
  isMember?: boolean;
  canInspect?: boolean;
  canSubmit?: boolean;
  canWithdraw?: boolean;
  canInvite?: boolean;
  name: string;
  description: string | null;
  githubUrl: string | null;
  demoUrl: string | null;
  submissionStatus: "draft" | "submitted";
  presentationTimingPreference: "no_preference" | "early" | "middle" | "late";
  responses: Record<string, unknown>;
  revision: number;
  formVersion: number;
  template: TemplateField[];
  sections: FormSection[];
  files?: {
    objectKey: string;
    fieldKey: string;
    fileName: string;
    mimeType: string;
    url: string;
    thumbnailUrl: string | null;
  }[];
  winners?: { challengeId: number; rank: number; challengeTitle: string }[];
  members: {
    userId: number;
    name: string | null;
    surname?: string | null;
    status: "active" | "invited" | "declined";
    photoUrl: string | null;
  }[];
  challenges: {
    id: number;
    title: string | Record<string, string>;
    mandatory: boolean;
    status?: string | null;
    position?: number | null;
    etaMinutes?: number | null;
    assignedRoomName?: string | null;
  }[];
}
export interface ProjectDefinition {
  version: number;
  template: TemplateField[];
  sections: FormSection[];
}
/**
 * "My projects" list: the member's projects, whether they may create one, and
 * pending invitations, as one cache entry (#1495). `invalidateProjectReads`
 * drops it after any project mutation.
 */
export const MY_PROJECTS_KEY = ["projects", "mine"] as const;
export interface MyProjectInvite {
  id: number;
  projectId: number;
  name: string;
  invitedBy: string | null;
}
export async function fetchMyProjects(signal?: AbortSignal) {
  const [mine, pending] = await Promise.all([
    api.get<{ projects: NativeProject[]; canCreate: boolean }>("/api/me/projects", { signal }),
    api.get<{ invites: MyProjectInvite[] }>("/api/me/projects/invites", { signal }),
  ]);
  return { projects: mine.projects, canCreate: mine.canCreate, invites: pending.invites };
}

export const nativeProjects = {
  get: (id: number) => api.get<NativeProject>(`/api/me/projects/${id}`),
  create: (name: string) => api.post<NativeProject>("/api/me/projects", { name }),
  saveDraft: (id: number, responses: Record<string, unknown>, revision: number) =>
    api.put<NativeProject>(`/api/me/projects/${id}/draft`, { responses, revision }),
  update: (
    id: number,
    body: {
      name?: string;
      presentationTimingPreference?: NativeProject["presentationTimingPreference"];
    },
  ) => api.patch<NativeProject>(`/api/me/projects/${id}`, body),
  submit: (id: number) => api.post<NativeProject>(`/api/me/projects/${id}/submit`, {}),
  withdrawSubmission: (id: number) =>
    api.post<NativeProject>(`/api/me/projects/${id}/withdraw-submission`, {}),
  invite: (id: number, email: string) => api.post(`/api/me/projects/${id}/invites`, { email }),
  respond: (id: number, action: "accept" | "decline") =>
    api.post(`/api/me/projects/${id}/invites/${action}`, {}),
  addChallenge: (id: number, challengeId: number) =>
    api.put(`/api/me/projects/${id}/challenges/${challengeId}`, {}),
  removeChallenge: (id: number, challengeId: number) =>
    api.delete(`/api/me/projects/${id}/challenges/${challengeId}`),
  definition: (signal?: AbortSignal) =>
    api.get<ProjectDefinition>("/api/projects/form", { signal }),
  saveDefinition: async (
    body: Pick<ProjectDefinition, "template" | "sections"> & { library_deletions?: string[] },
  ) => {
    const saved = await api.put<ProjectDefinition>("/api/projects/form", body);
    invalidateServerState(["project-form"]);
    return saved;
  },
};

export type StaffProjectSort = "id" | "name" | "commits" | "pullRequests" | "evaluation" | "score";

export type StaffProjectEvaluationFilter = "evaluated" | "in_progress" | "none";

/** Review aggregate of a project; only sent to viewers who may see reviews (H46, H55). */
export interface ProjectEvaluation {
  reviews: number;
  submitted: number;
  draft: number;
  /** Best submitted nota. */
  nota: number | null;
  judges: string[];
  /** The review to open; null while nothing has been reviewed. */
  entryId: number | null;
}

export interface StaffProjectQuery {
  q?: string;
  submission?: "draft" | "submitted";
  challengeId?: number;
  evaluation?: StaffProjectEvaluationFilter;
  memberIds?: number[];
  sort?: StaffProjectSort;
  dir?: "asc" | "desc";
  limit: number;
  offset: number;
}

export interface StaffProjectPage {
  repos: NativeProject[];
  /** Matches of every filter, before paging. */
  total: number;
  /** Matches of every filter except `submission`, so the status filter can show its counts. */
  counts: { draft: number; submitted: number };
}

/** Server-filtered, server-sorted page of the staff project list (H18, H46). */
export function loadStaffProjectPage(
  query: StaffProjectQuery,
  signal?: AbortSignal,
): Promise<StaffProjectPage> {
  const { memberIds, ...rest } = query;
  return api.get<StaffProjectPage>("/api/repos", {
    signal,
    query: { ...rest, memberIds: memberIds?.length ? memberIds.join(",") : undefined },
  });
}

export interface ProjectActivity {
  repoId: number;
  commits: number;
  pullRequests: number;
}

/** GitHub activity of the projects on screen; unlinked projects are absent. */
export async function loadProjectActivity(
  repoIds: number[],
  signal?: AbortSignal,
): Promise<Map<number, ProjectActivity>> {
  if (repoIds.length === 0) return new Map();
  const { teams } = await api.get<{ teams: ProjectActivity[] }>("/api/projects/github-activity", {
    signal,
    query: { repoIds: repoIds.join(","), limit: repoIds.length },
  });
  return new Map(teams.map((team) => [team.repoId, team]));
}

/** H20/H21: returning to a saved project must not resurrect a cached revision. */
export function invalidateProjectReads(id: number): void {
  invalidateServerState(["projects", "management"]);
  invalidateServerState(MY_PROJECTS_KEY);
  invalidateServerState(["project-challenges"]);
  invalidateServerState(["project-challenges", "staff"]);
  invalidateServerState(["project", String(id), "staff"]);
  invalidateServerState(["project", String(id), "member"]);
}
