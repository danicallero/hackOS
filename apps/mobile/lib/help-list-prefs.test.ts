const mockStore = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

import {
  defaultHelpListPrefs,
  readHelpListPrefs,
  resetHelpListPrefs,
  writeHelpListPrefs,
} from "./help-list-prefs";

describe("help list session preferences", () => {
  afterEach(() => resetHelpListPrefs());

  it("starts the open queue in its own order and the personal lists newest first", () => {
    expect(defaultHelpListPrefs("help").sort).toBeNull();
    expect(defaultHelpListPrefs("mine").sort).toBe("newest");
  });

  it("remembers a choice per list for the session", () => {
    writeHelpListPrefs("help", { sort: "oldest", challengeIds: [3], collapsed: ["claimed"] });
    expect(readHelpListPrefs("help")).toEqual({
      sort: "oldest",
      statuses: [],
      challengeIds: [3],
      collapsed: ["claimed"],
      groupBy: "status",
    });
    expect(readHelpListPrefs("mine")).toEqual(defaultHelpListPrefs("mine"));
  });

  it("preserves collapsed sections when only filters are cleared", () => {
    writeHelpListPrefs("help", {
      statuses: ["open"],
      challengeIds: [2],
      collapsed: ["claimed"],
    });
    writeHelpListPrefs("help", { statuses: [], challengeIds: [] });
    expect(readHelpListPrefs("help")).toMatchObject({
      statuses: [],
      challengeIds: [],
      collapsed: ["claimed"],
    });
  });

  it("returns to the defaults on reset", () => {
    writeHelpListPrefs("mine", {
      groupBy: "challenge",
      statuses: ["resolved"],
      collapsed: ["closed"],
    });
    resetHelpListPrefs("mine");
    expect(readHelpListPrefs("mine")).toEqual(defaultHelpListPrefs("mine"));
  });
});

type Prefs = typeof import("./help-list-prefs");
/** A fresh module graph, like a new app launch. */
function launch(): Prefs {
  let loaded!: Prefs;
  jest.isolateModules(() => {
    loaded = require("./help-list-prefs");
  });
  return loaded;
}

describe("help list preferences on the device", () => {
  beforeEach(() => mockStore.clear());

  it("saves each choice and restores it in a fresh launch", async () => {
    const first = launch();
    first.writeHelpListPrefs("help", {
      sort: "oldest",
      collapsed: ["claimed", "closed"],
      groupBy: "challenge",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = launch();
    await second.hydrateHelpListPrefs();
    expect(second.readHelpListPrefs("help")).toMatchObject({
      sort: "oldest",
      collapsed: ["claimed", "closed"],
      groupBy: "challenge",
    });
    expect(second.readHelpListPrefs("mine")).toEqual(second.defaultHelpListPrefs("mine"));
  });

  it("ignores non-string collapsed entries from older or malformed saves", async () => {
    mockStore.set(
      "hackos.help-list-prefs",
      JSON.stringify({ help: { collapsed: ["claimed", 42, null] } }),
    );
    const fresh = launch();
    await fresh.hydrateHelpListPrefs();
    expect(fresh.readHelpListPrefs("help").collapsed).toEqual(["claimed"]);
  });

  it("ignores an unreadable or malformed saved value", async () => {
    mockStore.set("hackos.help-list-prefs", "{nope");
    const fresh = launch();
    await fresh.hydrateHelpListPrefs();
    expect(fresh.readHelpListPrefs("help")).toEqual(fresh.defaultHelpListPrefs("help"));
  });

  it("forgets the choices when signing out", async () => {
    const prefs = launch();
    prefs.writeHelpListPrefs("mine", { sort: "oldest" });
    await prefs.clearHelpListPrefs();
    expect(mockStore.has("hackos.help-list-prefs")).toBe(false);
    expect(prefs.readHelpListPrefs("mine").sort).toBe("newest");
  });
});
