import type { FormSection, TemplateField } from "@hackos/shared/forms";
import type { JudgingWish, JudgingWishState } from "@hackos/shared/judging-wish";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import { projectPrizes } from "@hackos/shared/project-prizes";
import {
  formatEta,
  formatEtaMinutes,
  type HiddenPlaces,
  type QueueWait,
  type WaitClock,
} from "@hackos/shared/queue-ladder";
import { apiMutation } from "@/lib/api-mutation";
import { apiFetch } from "./api";
import type { EmptyArtKind } from "./brand-artwork";
import type { Lang, MessageKey } from "./i18n";

export interface NativeProject {
  id: number;
  name: string;
  submissionStatus: "draft" | "submitted";
  submittedAt?: string | null;
  presentationTimingPreference?: JudgingWish;
  /** Only for the team. */
  judgingWish?: JudgingWishState;
  responses: Record<string, unknown>;
  revision: number;
  template: TemplateField[];
  sections: FormSection[];
  members: {
    userId: number;
    name: string | null;
    status: "active" | "invited" | "declined";
    photoUrl?: string | null;
  }[];
  challenges: { id: number; title: string; mandatory?: boolean }[];
  presentations: {
    id: number;
    title: string;
    status: string;
    position?: number | null;
  }[];
  winners?: { challengeId: number; rank: number; challengeTitle?: string }[];
  githubUrl?: string | null;
  /** The signed-in person is on the team; a team never reports its own project. */
  isMember?: boolean;
  canEdit?: boolean;
  canSubmit?: boolean;
  /** Inside the submission window a team withdraws a submitted project to edit it. */
  canWithdraw?: boolean;
  canInvite?: boolean;
  /** ISO time the phase window closes; shown only when the server provides it. */
  submissionsCloseAt?: string | null;
  files?: ProjectFile[];
  /** The edition the project belongs to, when the server reports it. */
  edition?: { eventKey: string; name: string };
}
/** H20: reject incomplete payloads before the editor renders collection fields. */
export function parseNativeProject(value: unknown): NativeProject {
  if (!value || typeof value !== "object") throw new Error("Invalid project response");
  const project = value as Partial<NativeProject>;
  const collections = [
    project.template,
    project.sections,
    project.members,
    project.challenges,
    project.presentations,
  ];
  if (
    typeof project.id !== "number" ||
    typeof project.name !== "string" ||
    typeof project.revision !== "number" ||
    !["draft", "submitted"].includes(project.submissionStatus ?? "") ||
    !project.responses ||
    typeof project.responses !== "object" ||
    Array.isArray(project.responses) ||
    collections.some(
      (items) => !Array.isArray(items) || items.some((item) => !item || typeof item !== "object"),
    )
  ) {
    throw new Error("Invalid project response");
  }
  return project as NativeProject;
}

export interface ProjectFile {
  /** Local preview while the uploaded answer is being saved. */
  previewUri?: string;
  objectKey: string;
  url: string;
  thumbnailUrl?: string | null;
  fileName: string;
  mimeType: string;
  size?: number;
}
export interface ProjectInvite {
  id: number;
  projectId: number;
  name: string;
  invitedBy?: string | null;
}

/** One row of GET /api/queue/me (H38) as My Projects needs it. */
export interface ProjectQueueEntry {
  entryId: number;
  repoId: number;
  challengeId?: number;
  /** The queue's label: in a shared queue it names the group, not one challenge. */
  challengeTitle: string;
  status: string;
  position: number | null;
  etaMinutes: number | null;
  readAt?: number;
  hidden?: HiddenPlaces | null;
  room?: LocalizedRoom | null;
}

/** The queue lines shown under one project row; waiting entries first, by position. */
export function queueBriefFor(entries: ProjectQueueEntry[], projectId: number) {
  const rank = (entry: ProjectQueueEntry) =>
    entry.status === "completed" ? 2 : entry.status === "waiting" ? 1 : 0;
  return entries
    .filter((entry) => entry.repoId === projectId)
    .sort((a, b) => rank(a) - rank(b) || (a.position ?? 1e9) - (b.position ?? 1e9));
}

/** The entry of a project's challenge: by id, since a shared queue's title is the group's name. */
export function queueEntryOf(
  entries: ProjectQueueEntry[],
  projectId: number,
  challenge: { id: number; title: string },
) {
  const mine = entries.filter((entry) => entry.repoId === projectId);
  return (
    mine.find((entry) => entry.challengeId === challenge.id) ??
    mine.find((entry) => entry.challengeTitle === challenge.title)
  );
}

export type StateTone = "neutral" | "success" | "warning" | "accent" | "destructive" | "gold";

const QUEUE_STATUS_KEY: Record<string, MessageKey> = {
  waiting: "queueStatusWaiting",
  called: "queueStatusCalled",
  in_room: "queueStatusInRoom",
  presenting: "queueStatusPresenting",
  completed: "queueStatusCompleted",
  disqualified: "queueStatusDisqualified",
};

type QueueStatusTone = Exclude<StateTone, "gold">;

const QUEUE_STATUS_TONE: Record<string, QueueStatusTone> = {
  called: "warning",
  in_room: "accent",
  presenting: "accent",
  completed: "success",
  disqualified: "destructive",
};

/** H29, H38: one name and one colour per queue stage, for teams and staff, as in the web panel. */
export function queueStatusName(status: string, t: (key: MessageKey) => string) {
  return t(QUEUE_STATUS_KEY[status] ?? "queueStatusWaiting");
}

export function queueStatusTone(status: string): QueueStatusTone {
  return QUEUE_STATUS_TONE[status] ?? "neutral";
}

export function queueStatusOf(
  entry: QueueWait & {
    status: string;
    position?: number | null;
    room?: { name: string; location?: string | null } | null;
  },
  at: WaitClock,
  t: (key: MessageKey, vars?: Record<string, string>) => string,
) {
  const status =
    entry.status === "waiting" && entry.position != null
      ? t("queuePosition", { n: String(entry.position) })
      : entry.status === "presenting" || entry.status === "in_room"
        ? t("queueBeInRoom")
        : queueStatusName(entry.status, t);
  const eta = entry.status === "waiting" ? formatEta(entry, at, t) : null;
  // Where to be: the room of a called or presenting team, by name only. Silent when unknown.
  const place = entry.status !== "waiting" && entry.room ? entry.room.name : null;
  return {
    label: [status, place, eta].filter(Boolean).join(", "),
    tone: queueStatusTone(entry.status),
  };
}

export interface QueuePlace {
  icon: "list.number" | "door.left.hand.closed" | "door.left.hand.open" | "checkmark.circle";
  tone: StateTone;
  /** Only while waiting. */
  position: number | null;
  /** The next team to enter. */
  next: boolean;
  /** The turn is near or has been called: the only place drawn as a capsule. */
  urgent: boolean;
  /** What fits a capsule: the place, or the door or room to go to. */
  short: string;
  eta: string | null;
  /** The same with the time of the call, for a line of its own. */
  etaAtTime: string | null;
}

/** One queue of a project as its list row and its own page draw it (H38). */
export function queuePlaceOf(
  entry: QueueWait & {
    status: string;
    position?: number | null;
    room?: { name: string } | null;
  },
  at: WaitClock,
  t: (key: MessageKey, vars?: Record<string, string>) => string,
): QueuePlace {
  const tone = queueStatusTone(entry.status);
  const status = queueStatusOf({ ...entry, room: null }, at, t).label;
  if (entry.status === "waiting") {
    const position = entry.position ?? null;
    return {
      icon: "list.number",
      tone,
      position,
      next: position === 1,
      urgent: position === 1,
      short: position === null ? queueStatusName("waiting", t) : String(position),
      eta: position === null ? null : formatEtaMinutes(entry, at, t),
      etaAtTime: position === null ? null : formatEta(entry, at, t),
    };
  }
  const key =
    entry.status === "called"
      ? "queueListDoor"
      : entry.status === "in_room"
        ? "queueListEnter"
        : entry.status === "presenting"
          ? "queueListPresenting"
          : null;
  return {
    icon: !key
      ? "checkmark.circle"
      : entry.status === "called"
        ? "door.left.hand.closed"
        : "door.left.hand.open",
    tone,
    position: null,
    next: false,
    urgent: entry.status === "called" || entry.status === "in_room",
    short: key && entry.room ? t(key, { room: entry.room.name }) : status,
    eta: null,
    etaAtTime: null,
  };
}

/** H18, H60: the words for each prize, and for what else a winner entered. */
export function prizeWords(
  project: Pick<NativeProject, "winners" | "challenges">,
  t: (key: MessageKey, vars?: Record<string, string>) => string,
) {
  const { won, others } = projectPrizes(project);
  return {
    won,
    prizes: won.map(({ challengeTitle }) =>
      challengeTitle ? t("projectWinnerOf", { challenge: challengeTitle }) : t("projectWinner"),
    ),
    entered:
      won.length > 0 && others.length > 0
        ? t("projectAlsoEntered", { challenges: others.map((item) => item.title).join(", ") })
        : undefined,
  };
}

export function projectStateOf(project: Pick<NativeProject, "submissionStatus" | "winners">): {
  key: MessageKey;
  /** A word short enough for the capsule on a picture. */
  shortKey: MessageKey;
  tone: StateTone;
  /** Only for what there is to celebrate: a draft is a form to fill in. */
  art?: EmptyArtKind;
} {
  if (project.winners?.length)
    return { key: "projectWinner", shortKey: "projectShortWon", tone: "gold", art: "trophy" };
  return project.submissionStatus === "submitted"
    ? { key: "projectSubmitted", shortKey: "projectShortSent", tone: "success", art: "ship" }
    : { key: "projectDraft", shortKey: "projectShortDraft", tone: "warning" };
}

export interface GalleryPage {
  items: NativeProject[];
  total: number;
  page: number;
  pageSize: number;
}

/** H20: serialize saves so newer answers survive older request completion. */
export class ProjectDraftWriter {
  private responses: Record<string, unknown>;
  private savedGeneration = 0;
  private generation = 0;
  private inFlight: Promise<void> | null = null;
  constructor(
    private revision: number,
    responses: Record<string, unknown>,
    private save: (
      responses: Record<string, unknown>,
      revision: number,
    ) => Promise<{ revision: number }>,
  ) {
    this.responses = responses;
  }
  change(responses: Record<string, unknown>) {
    this.responses = responses;
    this.generation += 1;
  }
  get current() {
    return this.responses;
  }
  get dirty() {
    return this.savedGeneration !== this.generation;
  }
  get saving() {
    return this.inFlight !== null;
  }
  flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.drain().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }
  private async drain() {
    while (this.dirty) {
      const generation = this.generation;
      const result = await this.save(this.responses, this.revision);
      this.revision = result.revision;
      this.savedGeneration = generation;
    }
  }
}

/**
 * H20: one draft writer per project for the whole app session. Closing the
 * editor (back button, swipe, upload still running) never drops answers: the
 * writer keeps saving, and a reopened editor waits for it or resumes from the
 * answers it could not save yet.
 */
const draftWriters = new Map<number, ProjectDraftWriter>();
const draftTasks = new Map<number, Set<Promise<unknown>>>();

export function projectDraftWriter(project: Pick<NativeProject, "id" | "revision" | "responses">) {
  const existing = draftWriters.get(project.id);
  if (existing && (existing.dirty || existing.saving)) return existing;
  const writer = new ProjectDraftWriter(project.revision, project.responses, (answers, revision) =>
    apiMutation<{ revision: number }>(
      `/api/me/projects/${project.id}/draft`,
      {
        responses: answers,
        revision,
      },
      "PUT",
    ),
  );
  draftWriters.set(project.id, writer);
  return writer;
}

/** Forget unsaved answers after a conflict, so the server copy is loaded as is. */
export function discardProjectDraft(id: number) {
  draftWriters.delete(id);
}

/** Keep work that must finish even if its screen closes (uploads, name changes). */
export function trackProjectTask<T>(id: number, task: Promise<T>): Promise<T> {
  const tasks = draftTasks.get(id) ?? new Set<Promise<unknown>>();
  draftTasks.set(id, tasks);
  tasks.add(task);
  const done = () => tasks.delete(task);
  task.then(done, done);
  return task;
}

export async function settleProjectDrafts(id?: number) {
  const ids =
    id === undefined ? [...new Set([...draftTasks.keys(), ...draftWriters.keys()])] : [id];
  await Promise.allSettled(
    ids.flatMap((projectId) => [
      ...(draftTasks.get(projectId) ?? []),
      draftWriters.get(projectId)?.flush() ?? Promise.resolve(),
    ]),
  );
  // An upload that finished while waiting may have queued one more save.
  await Promise.allSettled(ids.map((projectId) => draftWriters.get(projectId)?.flush()));
}

type Localized = Partial<Record<Lang, string>> | string | null | undefined;

function localized(value: Localized, language: Lang) {
  if (value == null || typeof value === "string") return value ?? "";
  return value[language] || value.en || Object.values(value).find(Boolean) || "";
}

/** One published challenge as GET /api/public/challenges returns it (H45). */
interface PublicChallengeRow {
  id: number;
  title: Localized;
  description?: Localized;
  criteria?: Localized;
  prizes?: unknown[];
  enterprise?: { id: number; name: string; logoUrl: string | null; website: string | null };
}

export interface ChallengeDetail {
  id: number;
  title: string;
  description: string;
  criteria: string;
  prizes: string[];
  company: { id: number; name: string; logoUrl: string | null; website: string | null } | null;
}

function prizeText(prize: unknown, language: Lang): string {
  if (typeof prize === "string") return prize;
  if (!prize || typeof prize !== "object") return "";
  const item = prize as { title?: Localized; name?: Localized; description?: Localized };
  return localized(item.title ?? item.name ?? item.description, language);
}

function challengeDetail(item: PublicChallengeRow, language: Lang): ChallengeDetail {
  return {
    id: item.id,
    title: localized(item.title, language) || String(item.id),
    description: localized(item.description, language).trim(),
    criteria: localized(item.criteria, language).trim(),
    prizes: (item.prizes ?? []).map((prize) => prizeText(prize, language)).filter(Boolean),
    company: item.enterprise ?? null,
  };
}

/** The catalog as the API returns it (`{ items }`, localized titles), in catalog order. */
export async function fetchChallengeCatalogue(language: Lang) {
  const result = await apiFetch<{ items: PublicChallengeRow[] }>("/api/public/challenges");
  return result.items.map((item) => challengeDetail(item, language));
}

/** H45: a challenge's public brief; null once it is no longer published. */
export async function fetchChallengeDetail(language: Lang, id: number) {
  return (await fetchChallengeCatalogue(language)).find((item) => item.id === id) ?? null;
}

/**
 * Reuses every unchanged project object, so a refresh only touches rows that
 * were added, changed or removed and returns the same array when nothing did.
 */
export function mergeProjects(current: NativeProject[], next: NativeProject[]): NativeProject[] {
  const byId = new Map(current.map((project) => [project.id, project]));
  const merged = next.map((project) => {
    const existing = byId.get(project.id);
    return existing && JSON.stringify(existing) === JSON.stringify(project) ? existing : project;
  });
  return merged.length === current.length && merged.every((project, i) => project === current[i])
    ? current
    : merged;
}

/** What a project's picture is: its own image, else its first sponsor's logo, else a generated mesh. */
export function pickProjectFace(
  photoUri: string | null | undefined,
  sponsorLogoUrl: string | null | undefined,
): "photo" | "logo" | "mesh" {
  if (photoUri) return "photo";
  return sponsorLogoUrl ? "logo" : "mesh";
}
