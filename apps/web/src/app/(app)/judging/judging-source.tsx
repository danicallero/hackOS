"use client";

// H29-H39: components here never call `@/lib/queue` directly, so the demo cannot
// reach the network (docs/judging-demo.md).

import { REALTIME_SCOPES, reviewScope } from "@hackos/shared/events";
import { createContext, useContext } from "react";
import { useProjectGithubActivity } from "@/components/projects/github-activity";
import { liveTrackTiming, type TrackTimingSource } from "@/components/projects/track-timing";
import { api } from "@/lib/api";
import type { Challenge } from "@/lib/challenges";
import type { NativeProject } from "@/lib/native-projects";
import * as queue from "@/lib/queue";

type QueueApi = Pick<
  typeof queue,
  | "listRooms"
  | "listQueueGroups"
  | "getRoomView"
  | "getRoomPace"
  | "getChallengeProgress"
  | "searchTeams"
  | "moveQueueEntryToPosition"
  | "pauseRoom"
  | "setRoomWaitingQuota"
  | "resumeRoom"
  | "getReview"
  | "saveReview"
  | "getReviewVersions"
  | "openSession"
  | "closeSession"
  | "getSessions"
  | "getReviewFieldLeases"
  | "acquireReviewFieldLease"
  | "releaseReviewFieldLease"
>;

export type ProjectQueue = Pick<
  queue.RepoChallenge,
  "id" | "title" | "queue_group_id" | "status" | "room_id" | "room_name"
>;

export interface JudgingApi extends QueueApi {
  listChallenges: () => Promise<Challenge[]>;
  entryAction: (
    entryId: number,
    action: Parameters<typeof queue.entryAction>[1],
    body?: Record<string, unknown>,
  ) => Promise<unknown>;
  getProject: (repoId: number, signal?: AbortSignal) => Promise<NativeProject>;
  getProjectQueues: (repoId: number) => Promise<ProjectQueue[]>;
  timing: TrackTimingSource;
}

export interface JudgingSource {
  demo: boolean;
  /** Keeps the simulation's cache apart from the API's. */
  cacheScope: string;
  /** Empty when nothing is streamed. */
  queueScope: string;
  reviewScope: (entryId: number) => string;
  api: JudgingApi;
  useProjectActivity: (
    repoId: number,
  ) => { commits: number; pullRequests: number; merged: number } | null;
  projectHref: (repoId: number) => string;
  /** Stands in for the realtime stream. */
  subscribe?: (onChange: () => void) => () => void;
}

/** Wrappers look members up per call, so nothing is bound before use. */
export const liveJudgingSource: JudgingSource = {
  demo: false,
  cacheScope: "judging",
  queueScope: REALTIME_SCOPES.QUEUE,
  reviewScope,
  api: {
    listRooms: () => queue.listRooms(),
    listQueueGroups: () => queue.listQueueGroups(),
    listChallenges: () =>
      api.get<{ challenges: Challenge[] }>("/api/challenges").then((body) => body.challenges),
    getRoomView: (...args) => queue.getRoomView(...args),
    getRoomPace: (...args) => queue.getRoomPace(...args),
    getChallengeProgress: (...args) => queue.getChallengeProgress(...args),
    searchTeams: (...args) => queue.searchTeams(...args),
    entryAction: (...args) => queue.entryAction(...args),
    moveQueueEntryToPosition: (...args) => queue.moveQueueEntryToPosition(...args),
    pauseRoom: (...args) => queue.pauseRoom(...args),
    setRoomWaitingQuota: (...args) => queue.setRoomWaitingQuota(...args),
    resumeRoom: (...args) => queue.resumeRoom(...args),
    getReview: (...args) => queue.getReview(...args),
    saveReview: (...args) => queue.saveReview(...args),
    getReviewVersions: (...args) => queue.getReviewVersions(...args),
    openSession: (...args) => queue.openSession(...args),
    closeSession: (...args) => queue.closeSession(...args),
    getSessions: (...args) => queue.getSessions(...args),
    getReviewFieldLeases: (...args) => queue.getReviewFieldLeases(...args),
    acquireReviewFieldLease: (...args) => queue.acquireReviewFieldLease(...args),
    releaseReviewFieldLease: (...args) => queue.releaseReviewFieldLease(...args),
    getProject: (repoId, signal) => api.get<NativeProject>(`/api/repos/${repoId}`, { signal }),
    getProjectQueues: (...args) => queue.getRepoChallenges(...args),
    timing: liveTrackTiming,
  },
  useProjectActivity: (repoId) => useProjectGithubActivity(repoId)?.totals ?? null,
  projectHref: (repoId) => `/projects/${repoId}`,
};

const JudgingSourceContext = createContext<JudgingSource>(liveJudgingSource);

export const JudgingSourceProvider = JudgingSourceContext.Provider;

export function useJudgingSource(): JudgingSource {
  return useContext(JudgingSourceContext);
}
