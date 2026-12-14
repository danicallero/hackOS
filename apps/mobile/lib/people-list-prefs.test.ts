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
  clearPeopleListPrefs,
  defaultPeopleListPrefs,
  readPeopleListPrefs,
  resetPeopleListPrefs,
  writePeopleListPrefs,
} from "./people-list-prefs";

describe("people list preferences", () => {
  afterEach(() => resetPeopleListPrefs());

  it("starts sorted by name with no grouping or role filter", () => {
    expect(readPeopleListPrefs()).toEqual(defaultPeopleListPrefs);
  });

  it("remembers a choice and saves it for the next launch", async () => {
    writePeopleListPrefs({
      sort: "email:desc",
      groupByRole: true,
      roles: ["Mentor"],
      eventAccessOnly: true,
    });
    expect(readPeopleListPrefs()).toEqual({
      sort: "email:desc",
      groupByRole: true,
      roles: ["Mentor"],
      eventAccessOnly: true,
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(JSON.parse(mockStore.get("hackos.people-list-prefs") ?? "null")).toEqual(
      readPeopleListPrefs(),
    );
  });

  it("forgets the saved choice on sign-out", async () => {
    writePeopleListPrefs({ groupByRole: true });
    await clearPeopleListPrefs();
    expect(readPeopleListPrefs()).toEqual(defaultPeopleListPrefs);
    expect(mockStore.has("hackos.people-list-prefs")).toBe(false);
  });
});
