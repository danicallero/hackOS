import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, apiDownload } from "@/lib/api";
import type { StandTag } from "./stand-tags-card";

const env = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  confirmDiscard: vi.fn(),
}));

vi.mock("@/hooks/use-unsaved-changes-guard", () => ({
  confirmDiscardUnsavedChanges: env.confirmDiscard,
  useUnsavedChangesGuard: () => undefined,
}));

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
    apiDownload: vi.fn(),
    ApiError,
  };
});
vi.mock("@/hooks/use-live-reload", () => ({ useLiveReload: () => undefined }));
vi.mock("@/lib/toast", () => ({ toast: { error: env.toastError, success: env.toastSuccess } }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const del = vi.mocked(api.delete);
const put = vi.mocked(api.put);
const download = vi.mocked(apiDownload);
let tags: StandTag[];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  tags = [];
  for (const mock of [get, post, del, put, download]) mock.mockReset();
  env.toastError.mockReset();
  env.toastSuccess.mockReset();
  env.confirmDiscard.mockReset();
  get.mockImplementation((() => Promise.resolve({ tags })) as typeof api.get);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(props: { scannable?: boolean } = {}) {
  const { StandTagsCard } = await import("./stand-tags-card");
  await act(async () => {
    root.render(
      <StandTagsCard enterpriseId={5} enterpriseName="Acme" scannable={props.scannable ?? true} />,
    );
  });
}

function button(label: string) {
  return [...document.querySelectorAll("button")].find(
    (b) => b.textContent?.includes(label) || b.getAttribute("aria-label")?.includes(label),
  )!;
}

const uidInput = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
const submit = () =>
  document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!;
const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes(label),
  )!;
const addTag = async (kind: string) => {
  const user = userEvent.setup();
  await act(async () => user.click(button("standTagAdd")));
  await act(async () => user.click(menuItem(kind)));
};
const openLinking = () => addTag("standTagLinkNfc");

describe("StandTagsCard (#935)", () => {
  it("shows a single message without tags", async () => {
    await render();
    expect(get).toHaveBeenCalledWith("/api/enterprises/5/stand-tags");
    expect(container.textContent).toContain("standTagsEmpty");
  });

  it("links an NFC tag by its normalized UID", async () => {
    post.mockResolvedValue({
      id: 1,
      kind: "nfc",
      code: "04A1B2C3D4E5F6",
      createdAt: "2026-10-10T10:00:00.000Z",
    });
    await render();
    await openLinking();
    const user = userEvent.setup();
    await act(async () => user.type(uidInput(), "04:a1:b2:c3:d4:e5:f6"));
    await act(async () => user.click(submit()));
    expect(post).toHaveBeenCalledWith("/api/enterprises/5/stand-tags", {
      kind: "nfc",
      uid: "04A1B2C3D4E5F6",
    });
    expect(container.textContent).toContain("04A1B2C3D4E5F6");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("explains an invalid or already used UID inline", async () => {
    await render();
    await openLinking();
    const user = userEvent.setup();
    await act(async () => user.click(submit()));
    expect(document.body.textContent).toContain("fieldRequired");
    await act(async () => user.type(uidInput(), "04A1"));
    await act(async () => user.click(submit()));
    expect(post).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("standTagInvalidUid");

    const { ApiError } = await import("@/lib/api");
    post.mockRejectedValue(
      new (ApiError as unknown as new (s: number, c: string, m: string) => Error)(
        409,
        "conflict",
        "This tag is already in use",
      ),
    );
    await act(async () => user.clear(uidInput()));
    await act(async () => user.type(uidInput(), "04A1B2C3D4E5F6"));
    await act(async () => user.click(submit()));
    expect(document.body.textContent).toContain("standTagInUse");
    expect(env.toastError).not.toHaveBeenCalled();
  });

  it("keeps a typed UID until its discard is confirmed", async () => {
    env.confirmDiscard.mockResolvedValue(false);
    await render();
    await openLinking();
    const user = userEvent.setup();
    await act(async () => user.type(uidInput(), "04A1"));
    await act(async () => user.keyboard("{Escape}"));
    expect(env.confirmDiscard).toHaveBeenCalledWith(true);
    expect(uidInput().value).toBe("04A1");
  });

  it("generates a printable QR and removes a tag after confirmation", async () => {
    post.mockResolvedValue({
      id: 2,
      kind: "qr",
      code: "STAND-ABCDEFGHJKMNPQRS",
      createdAt: "2026-10-10T10:00:00.000Z",
    });
    del.mockResolvedValue(undefined);
    await render();
    const user = userEvent.setup();
    await addTag("standTagGenerateQr");
    expect(post).toHaveBeenCalledWith("/api/enterprises/5/stand-tags", { kind: "qr" });
    expect(container.querySelector("li svg title")?.textContent).toBe("Acme QR");
    await act(async () => user.click(button("standDownloadQrSvg")));
    expect(download).toHaveBeenCalledWith(
      "/api/enterprises/5/stand-tags/2/qr.svg",
      "STAND-ABCDEFGHJKMNPQRS.svg",
    );

    await act(async () => user.click(button("rowActionsAria")));
    await act(async () => user.click(menuItem("standTagRemove")));
    expect(document.body.textContent).toContain("standTagRemoveQrDesc");
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === "standTagRemove",
    ) as HTMLButtonElement;
    await act(async () => user.click(confirm));
    expect(del).toHaveBeenCalledWith("/api/enterprises/5/stand-tags/2");
    expect(container.textContent).toContain("standTagsEmpty");
  });

  it("edits a label in its row and keeps the draft when saving fails", async () => {
    tags = [
      { id: 3, kind: "nfc", code: "04A1", label: null, createdAt: "2026-10-10T10:00:00.000Z" },
    ] as StandTag[];
    const patch = vi.mocked(api.patch);
    patch.mockRejectedValueOnce(new Error("offline"));
    await render();
    const user = userEvent.setup();
    await act(async () => user.click(button("standTagEditLabel")));
    const field = () => container.querySelector<HTMLInputElement>("#stand-tag-label-3");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => user.type(field()!, " Lanyard "));
    await act(async () => user.click(button("saveChanges")));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(env.toastError).not.toHaveBeenCalled();
    expect(field()?.value).toBe(" Lanyard ");

    patch.mockResolvedValueOnce({ ...tags[0], label: "Lanyard" });
    await act(async () => user.click(button("saveChanges")));
    expect(patch).toHaveBeenLastCalledWith("/api/enterprises/5/stand-tags/3", { label: "Lanyard" });
    expect(field()).toBeNull();
    expect(container.textContent).toContain("Lanyard");
  });

  it("says when attendees cannot collect the stand, and lets staff turn scanning on", async () => {
    put.mockResolvedValue({ enterpriseId: 5, scannable: true, changed: true });
    await render({ scannable: false });
    expect(container.textContent).toContain("standNotScannableNotice");
    const user = userEvent.setup();
    await act(async () => user.click(button("standTurnOnScanning")));
    expect(put).toHaveBeenCalledWith("/api/enterprises/5/stand-scannable", { scannable: true });
  });

  it("names a badge or stand conflict when linking an NFC tag", async () => {
    const { ApiError } = await import("@/lib/api");
    const conflict = new (ApiError as unknown as new (s: number, c: string, m: string) => Error)(
      409,
      "conflict",
      "This tag is already in use",
    );
    Object.assign(conflict, { details: { code: "stand_tag_in_use", usedBy: "badge" } });
    post.mockRejectedValue(conflict);
    await render();
    await openLinking();
    const user = userEvent.setup();
    await act(async () => user.type(uidInput(), "04A1B2C3D4E5F6"));
    await act(async () => user.click(submit()));
    expect(document.body.textContent).toContain("standTagIsBadge");
  });
});
