import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomFormPanel } from "@/components/queue/room-form-panel";
import type { Room } from "@/lib/queue";

vi.mock("@/components/audit/audit-history", () => ({ AuditHistory: () => null }));
vi.mock("@/lib/i18n", () => ({
  LOCALES: ["es", "gl", "en"],
  useLocale: () => ({
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
    language: "es",
  }),
}));
vi.mock("@/components/common/translation-review", () => ({
  useTextTranslation: ({ value, onChange }: { value: object; onChange: (v: object) => void }) => ({
    menuProps: {},
    panel: null,
    write: (language: string, text: string) => onChange({ ...value, [language]: text }),
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
const submit = vi.fn(async () => {});

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  submit.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const open = (room: Partial<Room> | null) =>
  act(async () =>
    root.render(
      <RoomFormPanel
        open
        room={room as Room | null}
        enterprises={[
          { id: 10, name: "ACME" },
          { id: 20, name: "Globex" },
        ]}
        onOpenChange={() => {}}
        onCloseAutoFocus={() => {}}
        onSubmit={submit}
      />,
    ),
  );
const send = () =>
  act(async () =>
    document
      .querySelector("#room-form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );

const company = () => document.querySelector<HTMLButtonElement>("#room-form-enterprise");
const choose = async (name: string) => {
  await act(async () => company()?.click());
  const option = [...document.querySelectorAll<HTMLElement>("[role=option]")].find(
    (item) => item.textContent === name,
  );
  await act(async () => option?.click());
};
const acmeRoom = { id: 1, name: "Sala 1", status: "active", enterprise_id: 10 };

/** H29, H46 */
it("saves the company with the rest of the room, and lets it go", async () => {
  await open(acmeRoom);
  expect(company()?.textContent).toBe("ACME");
  expect(document.querySelectorAll("form button[type=submit], form [data-loading]")).toHaveLength(
    0,
  );
  await choose("Globex");
  await send();
  expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({ enterpriseId: "20" }));
  await choose("noEnterpriseAssigned");
  await send();
  expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({ enterpriseId: "" }));
});

it("does not ask for a company", async () => {
  await open(acmeRoom);
  expect(company()?.getAttribute("aria-required")).toBeNull();
  expect(
    document.querySelector("#room-form-enterprise-label [data-slot=required-mark]"),
  ).toBeNull();
});

it("says which queue the room leaves before the company changes", async () => {
  await open({ ...acmeRoom, queue_name: "Main" });
  const note = () => document.querySelector("[role=status]")?.textContent;
  expect(document.body.textContent).toContain('roomServingQueue {"queue":"Main"}');
  expect(note()).toBeUndefined();
  await choose("Globex");
  expect(note()).toBe('roomStopsServingQueue {"queue":"Main"}');
  await choose("ACME");
  expect(note()).toBeUndefined();
});

it("keeps the panel and what was typed when the save fails", async () => {
  submit.mockRejectedValueOnce(new Error("offline"));
  await open(acmeRoom);
  await choose("Globex");
  await send();
  expect(document.querySelector("[role=alert]")).not.toBeNull();
  expect(company()?.textContent).toBe("Globex");
});

/** H29, H50 */
it("keeps a room written before translations in the editor's language", async () => {
  await open({ id: 1, name: "Sala 1", location: "Planta 2", status: "active" });
  expect(document.querySelector<HTMLInputElement>("#room-form-name")?.value).toBe("Sala 1");
  await send();
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      name: { en: "", es: "Sala 1", gl: "" },
      location: { en: "", es: "Planta 2", gl: "" },
    }),
  );
});

it("refuses a room without a name in any language", async () => {
  await open(null);
  await send();
  expect(submit).not.toHaveBeenCalled();
  const name = document.querySelector("#room-form-name");
  expect(name?.getAttribute("aria-invalid")).toBe("true");
  expect(document.getElementById(name?.getAttribute("aria-describedby") ?? "")).not.toBeNull();
});
