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
