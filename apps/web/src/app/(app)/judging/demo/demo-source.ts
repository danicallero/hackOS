import type { Challenge } from "@/lib/challenges";
import type { Translate } from "@/lib/i18n";
import type { ProjectDefinition } from "@/lib/native-projects";
import type { JudgingSource, ProjectQueue } from "../judging-source";
import { buildDemoProject, demoProjectActivity, isInOtherChallenge } from "./content";
import {
  DEMO_CHALLENGE_ID,
  DEMO_OTHER_CHALLENGE_ID,
  DEMO_QUEUE_GROUP_ID,
  DEMO_ROOM_ID,
  type JudgingDemoContent,
  type JudgingDemoEngine,
} from "./engine";

let sourceCount = 0;

/** Runs engine work as a request would: later, and failing as a rejection. */
function respond<T>(work: () => T): Promise<T> {
  return Promise.resolve().then(work);
}

/** The judging workspace's data and actions, answered by the simulation (H29-H39). */
export function createDemoSource(
  engine: JudgingDemoEngine,
  content: JudgingDemoContent,
  definition: ProjectDefinition,
  t: Translate,
): JudgingSource {
  sourceCount += 1;
  const challenge = {
    id: DEMO_CHALLENGE_ID,
    title: content.challengeTitle,
    judging_panel_criteria: content.panel,
    enterprise_name: content.enterpriseName,
  } as Challenge;

  return {
    demo: true,
    cacheScope: `judging-demo-${sourceCount}`,
    queueScope: "",
    reviewScope: () => "",
    subscribe: engine.subscribe,
    useProjectActivity: demoProjectActivity,
    projectHref: (repoId) => `/judging/demo/projects/${repoId}`,
    api: {
      listRooms: () => respond(() => engine.listRooms()),
      listChallenges: () => respond(() => [challenge]),
      getRoomView: () => respond(() => engine.roomView()),
      getRoomPace: () => respond(() => engine.pace()),
      getChallengeProgress: () => respond(() => engine.progress()),
      searchTeams: (_challengeId, query) => respond(() => engine.search(query)),
      entryAction: (entryId, action, body) =>
        respond(() => engine.entryAction(entryId, action, body)),
      moveQueueEntryToPosition: (entryId, position) =>
        respond(() => engine.moveTo(entryId, position)),
      setRoomWaitingQuota: (_roomId, quota) => respond(() => engine.setWaitingQuota(quota)),
      pauseRoom: () => respond(() => engine.setPaused(true)),
      resumeRoom: () => respond(() => engine.setPaused(false)),
      getReview: (entryId) => respond(() => engine.review(entryId)),
      saveReview: (entryId, patch) => respond(() => engine.saveReview(entryId, patch)),
      getReviewVersions: (entryId) => respond(() => engine.reviewVersions(entryId)),
      openSession: (entryId) => respond(() => engine.openSession(entryId)),
      closeSession: (entryId) => respond(() => engine.closeSession(entryId)),
      getSessions: (entryId) => respond(() => engine.activeSessions(entryId)),
      getReviewFieldLeases: (entryId) => respond(() => engine.reviewLeases(entryId)),
      acquireReviewFieldLease: (entryId, field) =>
        respond(() => engine.acquireLease(entryId, field)),
      releaseReviewFieldLease: (entryId, field) =>
        respond(() => engine.releaseLease(entryId, field)),
      getProject: (repoId) =>
        respond(() => {
          const project = buildDemoProject(
            repoId,
            definition,
            t,
            window.location.origin,
            content.challengeTitle,
          );
          if (!project) throw new Error(`Unknown demo project ${repoId}`);
          return project;
        }),
      getProjectQueues: (repoId) => respond(() => projectQueues(repoId)),
      timing: {
        get: () => respond(() => engine.timing()),
        update: (_challengeId, timing) => respond(() => engine.setTiming(timing)),
      },
    },
  };

  function projectQueues(repoId: number): ProjectQueue[] {
    const entry = engine.entryOfRepo(repoId);
    const inRoom = entry?.assigned_room_id === DEMO_ROOM_ID;
    const own: ProjectQueue = {
      id: DEMO_CHALLENGE_ID,
      title: content.challengeTitle,
      queue_group_id: DEMO_QUEUE_GROUP_ID,
      status: entry?.status ?? "waiting",
      room_id: inRoom ? DEMO_ROOM_ID : null,
      room_name: inRoom ? content.roomName : null,
    };
    if (!isInOtherChallenge(repoId)) return [own];
    return [
      own,
      {
        id: DEMO_OTHER_CHALLENGE_ID,
        title: t("judgingDemoOtherChallenge"),
        queue_group_id: DEMO_QUEUE_GROUP_ID + 1,
        status: "waiting",
        room_id: null,
        room_name: null,
      },
    ];
  }
}
