"use client";

// Where the judging workspace reads and writes (H29-H39). The real API by
// default; the judging demo provides an in-memory one (docs/judging-demo.md).
// Components under this route call the source, never `@/lib/queue` directly,
// so a simulation cannot reach the network by accident.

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

/** What the project card shows of a `RepoChallenge`. */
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
  /** True for the practice workspace: no exports, no companion window, no stored preferences. */
  demo: boolean;
  /** First part of every cached read's key, so a simulation never shares data with the API. */
  cacheScope: string;
  /** Realtime scope of the queue; empty when nothing is streamed. */
  queueScope: string;
  reviewScope: (entryId: number) => string;
  api: JudgingApi;
  useProjectActivity: (
    repoId: number,
  ) => { commits: number; pullRequests: number; merged: number } | null;
  projectHref: (repoId: number) => string;
  /** Local changes to re-read, in place of the realtime stream. */
  subscribe?: (onChange: () => void) => () => void;
}

/** Members are looked up per call: nothing is bound before it is used. */
export const liveJudgingSource: JudgingSource = {
  demo: false,
  cacheScope: "judging",
  queueScope: REALTIME_SCOPES.QUEUE,
  reviewScope,
  api: {
    listRooms: () => queue.listRooms(),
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
