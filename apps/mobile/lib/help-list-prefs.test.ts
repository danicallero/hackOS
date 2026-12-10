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
    writeHelpListPrefs("help", { sort: "oldest", challengeIds: [3] });
    expect(readHelpListPrefs("help")).toEqual({
      sort: "oldest",
      statuses: [],
      challengeIds: [3],
      mineOnly: false,
      groupBy: "status",
    });
    expect(readHelpListPrefs("mine")).toEqual(defaultHelpListPrefs("mine"));
  });

  it("returns to the defaults on reset", () => {
    writeHelpListPrefs("mine", { groupBy: "challenge", statuses: ["resolved"] });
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
    first.writeHelpListPrefs("help", { sort: "oldest", mineOnly: true, groupBy: "challenge" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = launch();
    await second.hydrateHelpListPrefs();
    expect(second.readHelpListPrefs("help")).toMatchObject({
      sort: "oldest",
      mineOnly: true,
      groupBy: "challenge",
    });
    expect(second.readHelpListPrefs("mine")).toEqual(second.defaultHelpListPrefs("mine"));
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
