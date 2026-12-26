import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { translateMessage } from "@/lib/i18n";
import { setupReactRoot } from "@/test/react-root";
import { DeleteApplicationModal } from "./delete-application-modal";

vi.mock("@/lib/i18n", async (original) => {
  const actual = await original<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useLocale: () => ({
      language: "en",
      t: (key: Parameters<typeof actual.translateMessage>[1], vars?: Record<string, string>) =>
        actual.translateMessage("en", key, vars),
    }),
  };
});

const view = setupReactRoot();

const dialogText = async (rolesKept?: { id: number; name: string; people: number }[]) => {
  await act(async () =>
    view.root.render(
      <DeleteApplicationModal
        name="Hackers"
        rolesKept={rolesKept}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />,
    ),
  );
  return document.querySelector('[role="alertdialog"]')?.textContent ?? "";
};

describe("deleting a form that granted roles (H8, H11)", () => {
  it("says how many people keep each role", async () => {
    const text = await dialogText([
      { id: 1, name: "Participant", people: 212 },
      { id: 2, name: "Mentor", people: 1 },
    ]);
    expect(text).toContain("212 people keep the role “Participant”.");
    expect(text).toContain("1 person keeps the role “Mentor”.");
  });

  it.each([undefined, []])("says nothing about roles when nobody has one (%j)", async (roles) => {
    const text = await dialogText(roles);
    expect(text).toContain(translateMessage("en", "deleteApplicationWarning"));
    expect(text).not.toContain("role");
  });
});
