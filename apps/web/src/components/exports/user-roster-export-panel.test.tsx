import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveBlob } from "@/lib/download";
import type { UserListItem } from "@/lib/types";
import { setupScreen, text } from "@/test/screen";
import { UserRosterExportPanel } from "./user-roster-export-panel";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));
vi.mock("@/lib/download", () => ({ saveBlob: vi.fn() }));

const screen = setupScreen();
const INTOLERANCES = "GET /api/public/food-intolerances";

const user = (id: number, patch: Partial<UserListItem> = {}) =>
  ({
    id,
    name: "Sample",
    surname: `${id}`,
    email: `sample${id}@example.test`,
    visibleRoleName: "Mentor",
    shirtSize: "M",
    foodIntolerances: [],
    foodIntoleranceNotes: null,
    ...patch,
  }) as UserListItem;

const users = [
  user(1),
  user(2, { visibleRoleName: "Judge", foodIntolerances: [3], foodIntoleranceNotes: "No, thanks" }),
  user(3, { visibleRoleName: null, foodIntoleranceNotes: "Only soup" }),
];

const readText = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
  });

async function exported() {
  await screen.click("button", text("export"));
  await screen.until(() => expect(saveBlob).toHaveBeenCalledOnce());
  const [blob, name] = vi.mocked(saveBlob).mock.calls[0];
  expect(name).toBe("user-roster.csv");
  return (await readText(blob)).trim().split("\r\n");
}

const open = () =>
  screen.open(<UserRosterExportPanel users={users} open onOpenChange={() => {}} />);

beforeEach(() => {
  vi.mocked(saveBlob).mockClear();
  screen.net.reply(INTOLERANCES, { intolerances: [{ id: 3, label: { en: "Gluten" } }] });
});

describe("exporting the list of people (H11, H25)", () => {
  it("takes everybody with name, email and role", async () => {
    await open();
    expect(await exported()).toEqual([
      "name,email,role",
      "Sample 1,sample1@example.test,Mentor",
      "Sample 2,sample2@example.test,Judge",
      "Sample 3,sample3@example.test,",
    ]);
  });

  it("takes only who has a food need, naming it, and only the columns left on", async () => {
    await open();
    for (const column of ["email", "colRole", "foodIntolerances"] as const)
      await screen.click("checkbox", text(column));
    await screen.click("checkbox", text("userRosterDietaryOnly"));
    await screen.shows(text("peopleCountOther", { count: 2 }));
    expect(await exported()).toEqual([
      "name,foodIntolerances",
      'Sample 2,"Gluten, No, thanks"',
      "Sample 3,Only soup",
    ]);
  });

  it("takes only the roles chosen", async () => {
    await open();
    await screen.click("combobox", text("userRosterRoles"));
    await screen.click("option", "Judge");
    await screen.shows(text("peopleCountOther", { count: 1 }));
    expect(await exported()).toEqual(["name,email,role", "Sample 2,sample2@example.test,Judge"]);
  });

  it("downloads nothing when the food needs cannot be named", async () => {
    screen.net.reply(INTOLERANCES, () => new Response(null, { status: 500 }));
    await open();
    await screen.click("button", text("export"));
    await screen.shows(text("exportFailed"));
    expect(saveBlob).not.toHaveBeenCalled();
  });
});
