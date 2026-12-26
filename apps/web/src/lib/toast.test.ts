import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sileoMock = vi.hoisted(() => {
  let idSequence = 0;
  const nextId = (kind: string) => `${kind}-id-${++idSequence}`;
  return {
    success: vi.fn((_options: unknown) => nextId("success")),
    error: vi.fn((_options: unknown) => nextId("error")),
    warning: vi.fn((_options: unknown) => nextId("warning")),
    info: vi.fn((_options: unknown) => nextId("info")),
    show: vi.fn((_options: unknown) => nextId("loading")),
    action: vi.fn((_options: unknown) => nextId("action")),
    promise: vi.fn(
      async (promise: Promise<unknown> | (() => Promise<unknown>), _options?: unknown) =>
        typeof promise === "function" ? promise() : promise,
    ),
    dismiss: vi.fn(),
    clear: vi.fn(),
  };
});

vi.mock("sileo", () => ({ sileo: sileoMock }));

import { runLatestUndo, showErrorToast, toast, toastClosed } from "./toast";

describe("toast adapter", () => {
  beforeEach(() => {
    toast.clear();
    vi.clearAllMocks();
  });

  it("gives each notification its own id so Sileo can stack them", () => {
    toast.success("Saved");
    toast.success("Published");

    const first = sileoMock.success.mock.calls[0]?.[0] as
      | { id?: string; title?: string }
      | undefined;
    const second = sileoMock.success.mock.calls[1]?.[0] as
      | { id?: string; title?: string }
      | undefined;
    expect(first).toMatchObject({ title: "Saved" });
    expect(second).toMatchObject({ title: "Published" });
    expect(first?.id).not.toBe(second?.id);
  });

  it("maps descriptions and actions to Sileo's expandable content", () => {
    toast.info("Team called", {
      description: "Head to room 3",
      duration: 10_000,
      action: { label: "Undo", onClick: () => {} },
    });

    expect(sileoMock.info).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Team called",
        description: "Head to room 3",
        duration: 10_000,
        button: { title: "Undo", onClick: expect.any(Function) },
        autopilot: { expand: 150, collapse: 60_000 },
      }),
    );
  });

  it("keeps ordinary notifications compact and leaves expansion to real content", () => {
    toast.success("Guardado");

    const options = sileoMock.success.mock.calls[0]?.[0] as
      | {
          button?: { title?: string; onClick?: () => void };
          autopilot?: boolean;
        }
      | undefined;
    expect(options?.button).toBeUndefined();
    expect(options?.autopilot).toBeUndefined();
  });

  it("uses short routine feedback while keeping errors until dismissed", () => {
    toast.success("Saved");
    toast.info("Heads up");
    toast.error("Could not save");

    expect(sileoMock.success).toHaveBeenCalledWith(expect.objectContaining({ duration: 2_400 }));
    expect(sileoMock.info).toHaveBeenCalledWith(expect.objectContaining({ duration: 2_000 }));
    expect(sileoMock.error).toHaveBeenCalledWith(expect.objectContaining({ duration: null }));
  });

  it("keeps a brief error compact even when an action heading is defined", () => {
    toast.error("Judging has started.", "Añadir reto");
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Judging has started.",
        duration: null,
      }),
    );
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.not.objectContaining({ description: expect.anything() }),
    );
  });

  it("keeps short confirmations compact and uses their action heading for longer feedback", () => {
    toast.success("Guardado", { compactTitle: "Guardar perfil" });
    expect(sileoMock.success).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Guardado", duration: 2_400 }),
    );
    const message = "Your profile changes were saved successfully.";
    toast.success(message, { compactTitle: "Guardar perfil" });
    expect(sileoMock.success).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Guardar perfil",
        description: message,
        autopilot: { expand: 150, collapse: 60_000 },
      }),
    );
  });

  it("shows the server explanation beneath the concise error helper heading", () => {
    const message = "Challenges can no longer be changed after judging starts.";
    showErrorToast(new Error(message), "Could not add challenge", {
      compactTitle: "Añadir reto",
    });
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Añadir reto", description: message }),
    );
  });

  it("does not repeat the heading as its own description", () => {
    toast.error("Añadir reto", "Añadir reto");
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.not.objectContaining({ description: expect.anything() }),
    );
  });

  it("keeps short server failures compact through the error helper", () => {
    showErrorToast(new Error("Try again."), "Could not save profile", {
      compactTitle: "Guardar perfil",
    });
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Try again.", duration: null }),
    );
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.not.objectContaining({ description: expect.anything() }),
    );
  });

  it("opens an explicitly requested validation explanation under its action heading", () => {
    showErrorToast(new Error("Validation failed."), "Could not submit application", {
      compactTitle: "Enviar solicitud",
      description: "Add your email address and select a shirt size.",
    });
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Enviar solicitud",
        description: "Add your email address and select a shirt size.",
        autopilot: { expand: 150, collapse: 60_000 },
      }),
    );
  });

  it("keeps promise errors contextual, with their server detail, until they are closed", async () => {
    await toast.promise(Promise.resolve("done"), {
      compactTitle: "Subir archivo",
      loading: { title: "Uploading" },
      success: { title: "Uploaded" },
      error: { title: "Upload failed", autopilot: false },
    });
    const native = sileoMock.promise.mock.calls[0]?.[1] as unknown as {
      error: (error: Error) => object;
    };
    const message =
      "This file exceeds the upload limit. Choose a smaller file before trying again.";
    expect(native.error(new Error(message))).toMatchObject({
      title: "Subir archivo",
      description: message,
      duration: null,
      autopilot: false,
    });
  });

  it("spills an over-long error title into an auto-expanded description", () => {
    const longMessage = "D".repeat(120);
    toast.error(longMessage);

    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "No se ha podido completar. Inténtalo de nuevo.",
        description: longMessage,
      }),
    );
    const options = sileoMock.error.mock.calls[0]?.[0] as
      | { autopilot?: unknown; button?: unknown }
      | undefined;
    expect(options?.autopilot).toEqual({ expand: 150, collapse: 60_000 });
    expect(options?.button).toBeUndefined();
  });

  it("spills over-long warning titles the same way", () => {
    toast.warning("W".repeat(100));

    expect(sileoMock.warning).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Resultado de la acción",
        description: "W".repeat(100),
      }),
    );
  });

  it("leaves intentional short error titles as compact single-line toasts", () => {
    toast.error("No se pudo guardar");

    const options = sileoMock.error.mock.calls[0]?.[0] as
      | { title?: string; description?: unknown }
      | undefined;
    expect(options?.title).toBe("No se pudo guardar");
    expect(options?.description).toBeUndefined();
  });

  it.each([
    "success",
    "info",
    "action",
    "loading",
  ] as const)("expands long %s feedback and preserves the full message", (state) => {
    const message = "Challenges can no longer be changed after judging starts";
    toast[state](message);
    const mock = state === "loading" ? sileoMock.show : sileoMock[state];
    expect(mock).toHaveBeenCalledWith(
      expect.objectContaining({
        description: message,
        autopilot: { expand: 150, collapse: 60_000 },
      }),
    );
  });

  it("preserves descriptions and actions when a title overflows", () => {
    const message = "Challenges can no longer be changed after judging starts";
    toast.error(message, {
      description: "Contact the organizers.",
      action: { label: "Help", onClick: () => {} },
      autopilot: false,
    });
    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        description: `${message}\n\nContact the organizers.`,
        button: { title: "Help", onClick: expect.any(Function) },
        duration: null,
        autopilot: false,
      }),
    );
  });

  it("keeps the full review-fixtures server error readable", () => {
    const serverMessage =
      "Review fixtures are disabled until REVIEW_FIXTURE_PASSWORD and REVIEW_FIXTURE_DELETION_PIN are configured.";
    expect(serverMessage.length).toBeGreaterThan(80);
    toast.error(serverMessage);

    expect(sileoMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "No se ha podido completar. Inténtalo de nuevo.",
        description: serverMessage,
      }),
    );
  });

  it("coalesces identical plain feedback without restarting its timeline", () => {
    const first = toast.error("Couldn't call team", {
      description: "One member is active in another room.",
    });
    const second = toast.error("Couldn't call team", {
      description: "One member is active in another room.",
    });

    expect(second).toBe(first);
    expect(sileoMock.error).toHaveBeenCalledTimes(1);
  });

  it("shows the same error again once the first one was closed", () => {
    const first = toast.error("Couldn't call team");
    toastClosed(first);

    expect(toast.error("Couldn't call team")).not.toBe(first);
    expect(sileoMock.error).toHaveBeenCalledTimes(2);
  });

  it("reports a close once, whichever way it happens", () => {
    const onClose = vi.fn();
    const id = toast.success("Saved", { onClose });
    toast.dismiss(id);
    toastClosed(id);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sileoMock.success).toHaveBeenCalledWith(
      expect.not.objectContaining({ onClose: expect.anything() }),
    );
  });

  it("closes the toast when its action runs, so it cannot run twice", () => {
    const onClick = vi.fn();
    toast.success("Saved", { action: { label: "Undo", onClick } });
    const options = sileoMock.success.mock.calls[0]?.[0] as {
      id: string;
      button: { onClick: () => void };
    };
    options.button.onClick();

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(sileoMock.dismiss).toHaveBeenCalledWith(options.id);
  });

  it("runs the most recent Undo still on screen, once each", () => {
    const first = vi.fn();
    const second = vi.fn();
    const closed = vi.fn();
    toast.success("Moved", { undo: first });
    toast.success("Accepted", { undo: second });
    toastClosed(toast.success("Removed", { undo: closed }));

    expect(runLatestUndo()).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(runLatestUndo()).toBe(true);
    expect(first).toHaveBeenCalledTimes(1);
    expect(runLatestUndo()).toBe(false);
    expect(closed).not.toHaveBeenCalled();
  });

  it("leaves the label, time and shortcut of Undo to the toast library", () => {
    const src = resolve(process.cwd(), "src");
    const byHand = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /(?<!\.test)\.tsx?$/.test(file))
      .filter((file) =>
        /action: \{\s*label: t\("undo"\)/.test(readFileSync(join(src, file), "utf8")),
      );
    expect(byHand).toEqual([]);
  });

  it("gives every Undo the same time", () => {
    toast.success("Moved", { undo: () => {} });
    toast.action("Accepted", { undo: () => {} });
    expect(sileoMock.success).toHaveBeenCalledWith(expect.objectContaining({ duration: 6_000 }));
    expect(sileoMock.action).toHaveBeenCalledWith(expect.objectContaining({ duration: 6_000 }));
  });

  it("keeps the top-right stack bounded while preserving persistent work", () => {
    const loading = toast.loading("Uploading");
    const first = toast.info("First update");
    toast.info("Second update");
    toast.info("Third update");
    toast.info("Fourth update");

    expect(sileoMock.dismiss).toHaveBeenCalledWith(first);
    expect(sileoMock.dismiss).not.toHaveBeenCalledWith(loading);
  });

  it("treats an untyped toast as an informational notification", () => {
    toast("Get ready");

    expect(sileoMock.info).toHaveBeenCalledWith(expect.objectContaining({ title: "Get ready" }));
  });

  it("supports sticky loading and explicit action states", () => {
    toast.loading("Uploading", { description: "profile.pdf" });
    toast.action("Invite sent", {
      action: { label: "Copy link", onClick: vi.fn() },
    });

    expect(sileoMock.show).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "loading",
        duration: null,
        title: "Uploading",
        description: "profile.pdf",
      }),
    );
    expect(sileoMock.action).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Invite sent",
        button: expect.objectContaining({ title: "Copy link" }),
        duration: null,
        autopilot: { expand: 150, collapse: 60_000 },
      }),
    );
  });

  it("supports a custom icon without losing the Sileo state treatment", () => {
    toast.icon("Copied", { icon: "✓" });

    expect(sileoMock.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Copied",
        icon: "✓",
      }),
    );
  });

  it("keeps the native promise lifecycle on one toast", async () => {
    const result = await toast.promise(Promise.resolve({ id: 1 }), {
      loading: { title: "Saving" },
      success: { title: "Saved", description: "The changes are live." },
      error: { title: "Could not save" },
    });

    expect(result).toEqual({ id: 1 });
    expect(sileoMock.promise).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        loading: expect.objectContaining({ title: "Saving", duration: null }),
        success: expect.any(Function),
        error: expect.any(Function),
      }),
    );

    const promiseOptions = sileoMock.promise.mock.calls[0]?.[1] as {
      success?: (value: { id: number }) => { autopilot?: boolean };
    };
    expect(promiseOptions.success?.({ id: 1 })).toMatchObject({ autopilot: false });
  });

  it("opens actionable promise outcomes without requiring hover", () => {
    void toast.promise(Promise.resolve("done"), {
      loading: { title: "Working" },
      success: {
        title: "Done",
        description: "The result is ready.",
        action: { label: "Open", onClick: vi.fn() },
      },
      error: { title: "Failed" },
    });

    const promiseOptions = sileoMock.promise.mock.calls[0]?.[1] as {
      success?: (value: string) => { autopilot?: boolean };
    };
    expect(promiseOptions.success?.("done")).toMatchObject({
      autopilot: { expand: 150, collapse: 60_000 },
      duration: null,
    });
  });
});
