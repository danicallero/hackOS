import {
  defaultHelpListPrefs,
  readHelpListPrefs,
  resetHelpListPrefs,
  writeHelpListPrefs,
} from "./help-list-prefs";

describe("help list session preferences", () => {
  afterEach(() => resetHelpListPrefs());

  it("starts the open queue in its own order and the personal lists newest first", () => {
    expect(defaultHelpListPrefs("open").sort).toBeNull();
    expect(defaultHelpListPrefs("mine").sort).toBe("newest");
    expect(defaultHelpListPrefs("claims").sort).toBe("newest");
  });

  it("remembers a choice per list for the session", () => {
    writeHelpListPrefs("open", { sort: "oldest", challengeIds: [3] });
    expect(readHelpListPrefs("open")).toEqual({ sort: "oldest", statuses: [], challengeIds: [3] });
    expect(readHelpListPrefs("claims")).toEqual(defaultHelpListPrefs("claims"));
  });

  it("returns to the defaults on reset", () => {
    writeHelpListPrefs("mine", { sort: "challenge", statuses: ["resolved"] });
    resetHelpListPrefs("mine");
    expect(readHelpListPrefs("mine")).toEqual(defaultHelpListPrefs("mine"));
  });
});
