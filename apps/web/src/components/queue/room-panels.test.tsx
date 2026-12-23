import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssignmentsEditor } from "@/components/queue/room-panels";
import { LocaleProvider } from "@/lib/i18n";
import type { RoomAssignments } from "@/lib/queue";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary } from "@/lib/types";

vi.mock("@/lib/session", () => ({ useMe: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const acme: EnterpriseSummary = { id: 10, name: "ACME" };
const globex: EnterpriseSummary = { id: 20, name: "Globex" };

function assignedTo(
  enterprise: EnterpriseSummary,
  queueGroup: { id: number; display_name: string } | null = null,
): RoomAssignments {
  return {
    roomId: 7,
    room: { id: 7, name: "Room 7" } as RoomAssignments["room"],
    enterprise: {
      enterprise_id: enterprise.id,
      enterprise_name: enterprise.name,
      assigned_at: "2026-01-01T00:00:00.000Z",
      assigned_by: null,
      assigned_by_name: null,
      assigned_by_surname: null,
      assigned_by_email: null,
    },
    queueGroup: queueGroup
      ? {
          id: queueGroup.id,
          display_name: queueGroup.display_name,
          enterprise_id: enterprise.id,
          enterprise_name: enterprise.name,
          assigned_at: "2026-01-01T00:00:00.000Z",
          assigned_by: null,
          assigned_by_name: null,
          assigned_by_surname: null,
          assigned_by_email: null,
        }
      : null,
    challenges: [],
    judges: [],
  };
}

describe("AssignmentsEditor", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function render(assignments: RoomAssignments | null, enterprises: EnterpriseSummary[]) {
    act(() => {
      root.render(
        <LocaleProvider>
          <AssignmentsEditor
            roomId={7}
            assignments={assignments}
            enterprises={enterprises}
            onSetEnterprise={async () => {}}
            onClearEnterprise={async () => {}}
          />
        </LocaleProvider>,
      );
    });
  }

  const enterpriseTrigger = () => container.querySelector("#room-enterprise-7");

  it("shows the enterprise picker listing every enterprise", () => {
    render(null, [acme, globex]);
    expect(enterpriseTrigger()).not.toBeNull();
  });

  it("shows only the assigned enterprise, no queue/challenge naming", () => {
    render(assignedTo(globex), [acme, globex]);
    expect(container.textContent).toContain("Globex");
  });

  it("hints to link a queue when the enterprise isn't serving one yet", () => {
    render(assignedTo(globex), [acme, globex]);
    expect(container.textContent).toContain("Colas de evaluación");
  });

  it("shows which queue the room is serving once one is linked", () => {
    render(assignedTo(globex, { id: 1, display_name: "Retos Globex" }), [acme, globex]);
    expect(container.textContent).toContain("Retos Globex");
  });

  it("keeps Unlink reachable whenever an enterprise is assigned", () => {
    render(assignedTo(globex), [acme, globex]);
    expect(container.textContent).toContain("Desvincular");
  });

  it("defaults the picker to the room's current enterprise", () => {
    render(assignedTo(globex), [acme, globex]);
    expect(enterpriseTrigger()?.textContent).toContain("Globex");
  });

  it("hides the picker when there are no enterprises at all", () => {
    render(null, []);
    expect(enterpriseTrigger()).toBeNull();
  });

  it.each([
    ["gives the company back", null, true],
    [
      "offers no Undo when the room also stops serving its queue",
      { id: 3, display_name: "Main" },
      false,
    ],
  ])("clearing the company %s", async (_, queueGroup, reversible) => {
    const success = vi.spyOn(toast, "success").mockReturnValue("");
    const onSetEnterprise = vi.fn(async () => {});
    await act(async () =>
      root.render(
        <LocaleProvider>
          <AssignmentsEditor
            roomId={7}
            assignments={assignedTo(acme, queueGroup)}
            enterprises={[acme, globex]}
            onSetEnterprise={onSetEnterprise}
            onClearEnterprise={async () => {}}
          />
        </LocaleProvider>,
      ),
    );
    const buttons = [...container.querySelectorAll("button")];
    await act(async () => buttons.at(-1)?.click());
    const undo = success.mock.calls[0][1]?.undo;
    expect(Boolean(undo)).toBe(reversible);
    undo?.();
    expect(onSetEnterprise.mock.calls).toEqual(reversible ? [[10]] : []);
    success.mockRestore();
  });
});
