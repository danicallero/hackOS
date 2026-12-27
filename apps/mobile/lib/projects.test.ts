import {
  type NativeProject,
  ProjectDraftWriter,
  pickProjectFace,
  projectDraftWriter,
  projectStateOf,
  queueBriefFor,
  queueEntryOf,
  queuePlaceOf,
  queueStatusOf,
  settleProjectDrafts,
  trackProjectTask,
  winsOf,
} from "./projects";

jest.mock("./api", () => ({ apiFetch: jest.fn() }));

const at = { now: 0, clock: (ms: number) => `+${ms / 60_000}` };

it("serializes in-flight autosaves and sends newer edits using the returned revision (H20)", async () => {
  let finish!: (value: { revision: number }) => void;
  const save = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ revision: 9 });
  const writer = new ProjectDraftWriter(7, {}, save);
  writer.change({ description: "first" });
  const flushing = writer.flush();
  writer.change({ description: "newer" });
  expect(save).toHaveBeenCalledTimes(1);
  finish({ revision: 8 });
  await flushing;
  expect(save.mock.calls).toEqual([
    [{ description: "first" }, 7],
    [{ description: "newer" }, 8],
  ]);
  expect(writer.dirty).toBe(false);
});

it("keeps failed answers and revision for an explicit retry (H20)", async () => {
  const save = jest
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ revision: 3 });
  const writer = new ProjectDraftWriter(2, {}, save);
  writer.change({ link: "https://example.com" });
  await expect(writer.flush()).rejects.toThrow("offline");
  expect(writer.dirty).toBe(true);
  await writer.flush();
  expect(save).toHaveBeenLastCalledWith({ link: "https://example.com" }, 2);
  expect(writer.dirty).toBe(false);
});

it("keeps saving every edit after its editor closes (H20)", async () => {
  let finish!: (value: { revision: number }) => void;
  const save = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<{ revision: number }>((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ revision: 2 });
  const writer = new ProjectDraftWriter(0, {}, save);
  writer.change({ title: "one" });
  const flushing = writer.flush();
  writer.change({ title: "two" });
  finish({ revision: 1 });
  await flushing;
  expect(save).toHaveBeenLastCalledWith({ title: "two" }, 1);
  expect(writer.dirty).toBe(false);
});

it("reuses a project's unsaved writer for the next editor and waits for its uploads (H20)", async () => {
  const { apiFetch } = jest.requireMock("./api") as { apiFetch: jest.Mock };
  apiFetch.mockRejectedValueOnce(new Error("offline"));
  const project = { id: 41, revision: 3, responses: {} };
  const first = projectDraftWriter(project);
  first.change({ photos: ["a"] });
  await expect(first.flush()).rejects.toThrow("offline");
  const second = projectDraftWriter(project);
  expect(second).toBe(first);
  expect(second.current).toEqual({ photos: ["a"] });
  let uploaded!: () => void;
  const upload = trackProjectTask(41, new Promise<void>((resolve) => (uploaded = resolve)));
  apiFetch.mockResolvedValue({ revision: 4 });
  let settled = false;
  const settling = settleProjectDrafts(41).then(() => {
    settled = true;
  });
  await Promise.resolve();
  expect(settled).toBe(false);
  uploaded();
  await upload;
  await settling;
  expect(first.dirty).toBe(false);
  // Once saved, the next editor starts from the server copy.
  expect(projectDraftWriter({ ...project, revision: 4 })).not.toBe(first);
});

describe("mergeProjects (H18)", () => {
  const project = (id: number, name = `p${id}`) =>
    ({ id, name, challenges: [], winners: [] }) as unknown as import("./projects").NativeProject;

  it("returns the same array when nothing changed", () => {
    const { mergeProjects } = require("./projects");
    const current = [project(1), project(2)];
    expect(mergeProjects(current, [project(1), project(2)])).toBe(current);
  });

  it("keeps unchanged rows, updates edited ones and adds new ones", () => {
    const { mergeProjects } = require("./projects");
    const current = [project(1), project(2)];
    const merged = mergeProjects(current, [project(3), project(1), project(2, "renamed")]);
    expect(merged.map((item: { id: number }) => item.id)).toEqual([3, 1, 2]);
    expect(merged[1]).toBe(current[0]);
    expect(merged[2]).not.toBe(current[1]);
  });
});

describe("project state and queue status (H19-H21)", () => {
  const t = ((key: string, vars?: Record<string, string>) =>
    vars ? `${key}(${Object.values(vars).join(",")})` : key) as never;

  it("reads winner before submitted before draft", () => {
    expect(projectStateOf({ submissionStatus: "draft" })).toEqual({
      key: "projectDraft",
      shortKey: "projectShortDraft",
      tone: "warning",
    });
    expect(projectStateOf({ submissionStatus: "submitted" })).toMatchObject({
      key: "projectSubmitted",
      art: "ship",
    });
    expect(
      projectStateOf({
        submissionStatus: "submitted",
        winners: [{ challengeId: 1, rank: 1 }],
      }),
    ).toEqual({
      key: "projectWinner",
      shortKey: "projectShortWon",
      tone: "gold",
      art: "trophy",
    });
  });

  it("joins a waiting entry's position and estimate and marks a call as a warning", () => {
    expect(
      queueStatusOf({ status: "waiting", position: 2, etaMinutes: 10, readAt: 0 }, at, t),
    ).toEqual({
      label: "queuePosition(2), queueEtaAtTime(queueEtaMinutes(10),+10)",
      tone: "neutral",
    });
    expect(queueStatusOf({ status: "called" }, at, t)).toEqual({
      label: "queueStatusCalled",
      tone: "warning",
    });
  });
});

describe("pickProjectFace (H19)", () => {
  it("prefers the project's own image, then the first sponsor's logo, then the mesh", () => {
    expect(pickProjectFace("/a.png", "/logo.png")).toBe("photo");
    expect(pickProjectFace(null, "/logo.png")).toBe("logo");
    expect(pickProjectFace(undefined, null)).toBe("mesh");
  });
});

describe("queueStatusOf names the room (H29)", () => {
  const t = ((key: string, vars?: Record<string, string>) => `${key}${vars?.n ?? ""}`) as never;
  const status = (entry: Parameters<typeof queueStatusOf>[0]) => queueStatusOf(entry, at, t).label;
  it("adds the door or room of a called or presenting entry, and nothing when unknown", () => {
    expect(status({ status: "called", room: { name: "2.4", location: "Floor 2" } })).toBe(
      "queueStatusCalled, 2.4",
    );
    expect(status({ status: "presenting", room: { name: "2.4" } })).toBe("queueBeInRoom, 2.4");
    expect(status({ status: "called", room: null })).toBe("queueStatusCalled");
    expect(status({ status: "waiting", position: 1, room: { name: "2.4" } })).toBe(
      "queuePosition1",
    );
    expect(status({ status: "waiting", position: 1, etaMinutes: 10, readAt: 0 })).toMatch(
      /^queuePosition1, /,
    );
  });
});

describe("short state labels (H19)", () => {
  it("fit a capsule of about 60% of the thumb in every language", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    for (const language of ["en", "es", "gl"]) {
      const messages = JSON.parse(
        fs.readFileSync(
          path.join(__dirname, `../../../packages/shared/locales/${language}/mobile.json`),
          "utf8",
        ),
      );
      for (const key of ["projectShortSent", "projectShortDraft", "projectShortWon"])
        expect(messages[key].length).toBeLessThanOrEqual(8);
    }
  });
});

describe("queuePlaceOf (H29, H38)", () => {
  const t = ((key: string, vars?: Record<string, string>) =>
    `${key}(${Object.values(vars ?? {}).join("|")})`) as never;
  it("gives the place and the time left while the team waits", () => {
    expect(
      queuePlaceOf({ status: "waiting", position: 3, etaMinutes: 25, readAt: 0 }, at, t),
    ).toMatchObject({
      eta: "queueEtaMinutes(25)",
      etaAtTime: "queueEtaAtTime(queueEtaMinutes(25)|+25)",
      next: false,
      urgent: false,
      position: 3,
      short: "3",
    });
    expect(
      queuePlaceOf({ status: "waiting", position: 1, etaMinutes: 10, readAt: 0 }, at, t).next,
    ).toBe(true);
  });
  it("gives the door or room to go to once the team is called", () => {
    const room = { name: "2.4" };
    expect(queuePlaceOf({ status: "called", position: 1, room }, at, t)).toMatchObject({
      eta: null,
      next: false,
      urgent: true,
      position: null,
      short: "queueListDoor(2.4)",
      tone: "warning",
    });
    expect(queuePlaceOf({ status: "in_room", room }, at, t).short).toBe("queueListEnter(2.4)");
    expect(queuePlaceOf({ status: "presenting", room }, at, t).short).toBe(
      "queueListPresenting(2.4)",
    );
  });
  it("names the state when there is neither place nor room", () => {
    expect(queuePlaceOf({ status: "waiting", position: null }, at, t).short).toBe(
      "queueStatusWaiting()",
    );
    expect(queuePlaceOf({ status: "called", room: null }, at, t).short).toBe("queueStatusCalled()");
  });
});

describe("winsOf (H60)", () => {
  it("follows the project's challenges, so the order does not tell the places", () => {
    const challenges = [{ id: 1 }, { id: 2 }] as NativeProject["challenges"];
    const winners = [
      { challengeId: 2, rank: 1 },
      { challengeId: 1, rank: 3 },
    ];
    expect(winsOf({ challenges, winners }).map((win) => win.challengeId)).toEqual([1, 2]);
    expect(winsOf({ challenges, winners: [] })).toEqual([]);
  });
});

describe("list entry labels fit one line (H29)", () => {
  it("keep every label short in every language", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    for (const language of ["en", "es", "gl"]) {
      const messages = JSON.parse(
        fs.readFileSync(
          path.join(__dirname, `../../../packages/shared/locales/${language}/mobile.json`),
          "utf8",
        ),
      );
      for (const key of ["queueListDoor", "queueListEnter", "queueListPresenting"])
        expect(messages[key].replace("{room}", "2.4").length).toBeLessThanOrEqual(18);
    }
  });
});

describe("which queue entry belongs to a project (H29, H38)", () => {
  const entry = (entryId: number, repoId: number, challengeId: number, more = {}) => ({
    entryId,
    repoId,
    challengeId,
    challengeTitle: "Shared queue",
    status: "waiting",
    position: null,
    etaMinutes: null,
    ...more,
  });

  it("takes the entry of this project and this challenge, by id before title", () => {
    const entries = [entry(1, 9, 2), entry(2, 5, 1), entry(3, 5, 2)];
    const find = (id: number, title: string) => queueEntryOf(entries, 5, { id, title })?.entryId;
    expect(find(2, "Shared queue")).toBe(3);
    expect(find(7, "Shared queue")).toBe(2);
    expect(find(7, "Another")).toBeUndefined();
    expect(queueEntryOf(entries, 6, { id: 2, title: "Shared queue" })).toBeUndefined();
  });

  it("lists only this project's entries: called, then by place, then finished", () => {
    const entries = [
      entry(1, 5, 1, { status: "completed" }),
      entry(2, 5, 2, { position: 8 }),
      entry(3, 9, 3, { position: 1 }),
      entry(4, 5, 4, { position: 2 }),
      entry(5, 5, 5, { status: "called" }),
      entry(6, 5, 6),
    ];
    expect(queueBriefFor(entries, 5).map(({ entryId }) => entryId)).toEqual([5, 4, 2, 6, 1]);
  });
});
