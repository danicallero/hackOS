import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomFormPanel } from "@/components/queue/room-form-panel";
import type { Room } from "@/lib/queue";

vi.mock("@/lib/i18n", () => ({
  LOCALES: ["es", "gl", "en"],
  useLocale: () => ({ t: (key: string) => key, language: "es" }),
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
        mode={room ? "edit" : "create"}
        room={room as Room | null}
        assignments={null}
        enterprises={[]}
        detailsError={null}
        onRetryDetails={async () => {}}
        onOpenChange={() => {}}
        onCloseAutoFocus={() => {}}
        onSubmit={submit}
        onSetEnterprise={async () => {}}
        onClearEnterprise={async () => {}}
      />,
    ),
  );
const send = () =>
  act(async () =>
    document
      .querySelector("#room-form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );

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
