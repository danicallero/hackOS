"use client";

import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { type ComponentType, createElement, type ReactNode } from "react";
import { type SileoOptions, type SileoPosition, sileo } from "sileo";
import { ApiError } from "./api";
import { apiErrorCopy, canRetry } from "./api-error-text";
import { isLanguage, translateMessage } from "./i18n";
import type { Language } from "./types";

interface ToastAction {
  label: string;
  onClick: () => void;
  /** The handler turns this toast into its own result, so a press does not close it. */
  keepsToast?: boolean;
}

/** An error waits for the reader, so it takes no duration. */
type ErrorToastOptions = Omit<ToastOptions, "duration" | "undo">;

interface ToastOptions {
  /** Used when the message cannot fit. */
  compactTitle?: string;
  autopilot?: SileoOptions["autopilot"];
  description?: SileoOptions["description"];
  duration?: SileoOptions["duration"];
  fill?: SileoOptions["fill"];
  icon?: SileoOptions["icon"];
  position?: SileoPosition;
  roundness?: SileoOptions["roundness"];
  styles?: SileoOptions["styles"];
  title?: string;
  action?: ToastAction;
  /**
   * Offers Undo for `UNDO_MS`, on its button and on the undo shortcut. Every Undo goes through
   * here, so none is missing the shortcut or has its own duration.
   */
  undo?: () => void;
  /** Runs once when the toast leaves: ×, swipe, timeout, its action, or `toast.dismiss`. */
  onClose?: () => void;
}

type ToastPromiseContent = Omit<ToastOptions, "onClose" | "undo"> & { title: string };
type ToastPromiseError = Omit<ToastPromiseContent, "duration">;
type ToastIconOptions = ToastOptions & {
  icon: NonNullable<SileoOptions["icon"]>;
};

interface ToastPromiseOptions<T> {
  compactTitle?: string;
  loading: ToastPromiseContent;
  success: ToastPromiseContent | ((value: T) => ToastPromiseContent);
  error: ToastPromiseError | ((error: unknown) => ToastPromiseError);
  action?: ToastPromiseContent | ((value: T) => ToastPromiseContent);
  position?: SileoPosition;
}

type ToastMessage = ReactNode;
type ToastMethod = (message: ToastMessage, options?: ToastOptions) => string;
type ToastErrorMethod = (
  message: ToastMessage,
  compactTitleOrOptions?: string | ErrorToastOptions,
) => string;
type ToastIconMethod = (message: ToastMessage, options: ToastIconOptions) => string;
type SileoOptionsWithId = SileoOptions & { id: string };
type ToastState = "success" | "error" | "warning" | "info" | "action";
type NativePromiseOptions<T> = {
  loading: SileoOptions;
  success: SileoOptions | ((value: T) => SileoOptions);
  error: SileoOptions | ((error: unknown) => SileoOptions);
  action?: SileoOptions | ((value: T) => SileoOptions);
  position?: SileoPosition;
};

const DEFAULT_DURATIONS: Record<ToastState, number | null> = {
  success: 2_400,
  error: null,
  warning: 3_600,
  info: 2_000,
  action: null,
};

const UNDO_MS = 6_000;
const DEFAULT_POSITION: SileoPosition = "top-right";
const MAX_VISIBLE_TOASTS = 3;
function titleFits(title: string) {
  if (title.includes("\n")) return false;
  if (typeof document === "undefined") return title.length <= 36;
  const probe = document.createElement("span");
  probe.style.cssText =
    "position:fixed;visibility:hidden;white-space:pre;font-family:var(--font-sans);font-size:var(--font-size-body);font-weight:600";
  probe.textContent = title;
  document.body.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width ? width <= Math.min(350, window.innerWidth - 32) - 80 : title.length <= 36;
}

type TrackedToast = {
  createdAt: number;
  dedupeKey?: string;
  persistent: boolean;
  position: SileoPosition;
  priority: number;
  onClose?: () => void;
  undo?: () => void;
};

const trackedToasts = new Map<string, TrackedToast>();
const dedupedToastIds = new Map<string, string>();

/** Safe to call twice: only the first call for a toast finds it. */
export function toastClosed(id: string) {
  const tracked = trackedToasts.get(id);
  if (!tracked) return;
  trackedToasts.delete(id);
  if (tracked.dedupeKey && dedupedToastIds.get(tracked.dedupeKey) === id) {
    dedupedToastIds.delete(tracked.dedupeKey);
  }
  tracked.onClose?.();
}

function dismissToast(id: string) {
  toastClosed(id);
  sileo.dismiss(id);
}

/** The most recent Undo still on screen; false when there is none. */
export function runLatestUndo(): boolean {
  const latest = [...trackedToasts].findLast(([, tracked]) => tracked.undo);
  if (!latest) return false;
  const [id, { undo }] = latest;
  dismissToast(id);
  undo?.();
  return true;
}

function clearTrackedToasts(position?: SileoPosition) {
  for (const [id, tracked] of trackedToasts) {
    if (position === undefined || tracked.position === position) toastClosed(id);
  }
}

function dedupeKey(method: ToastState, options: SileoOptions): string | undefined {
  // Rich and action toasts stay independent so an Undo or explanation is never hidden.
  if (
    (options.duration === null && method !== "error") ||
    options.button ||
    options.icon ||
    typeof options.title !== "string" ||
    (options.description !== undefined && typeof options.description !== "string")
  ) {
    return undefined;
  }
  return [
    method,
    options.position ?? DEFAULT_POSITION,
    options.title,
    options.description ?? "",
  ].join("::");
}

function priorityFor(state: ToastState | "loading") {
  if (state === "loading") return 4;
  if (state === "error" || state === "action") return 3;
  if (state === "warning") return 2;
  return 1;
}

function trimToastStack(position: SileoPosition) {
  while (true) {
    const inPosition = [...trackedToasts.entries()].filter(
      ([, tracked]) => tracked.position === position,
    );
    if (inPosition.length <= MAX_VISIBLE_TOASTS) return;

    const candidates = inPosition
      .filter(([, tracked]) => !tracked.persistent)
      .sort(
        ([, left], [, right]) => left.priority - right.priority || left.createdAt - right.createdAt,
      );
    const oldestDismissible = candidates[0];
    if (!oldestDismissible) return;

    const [id] = oldestDismissible;
    dismissToast(id);
  }
}

function trackToast(
  id: string,
  options: Pick<SileoOptions, "duration" | "position">,
  state: ToastState | "loading",
  key?: string,
  { onClose, undo }: Pick<ToastOptions, "onClose" | "undo"> = {},
) {
  trackedToasts.set(id, {
    createdAt: Date.now(),
    dedupeKey: key,
    persistent: options.duration === null,
    position: options.position ?? DEFAULT_POSITION,
    priority: priorityFor(state),
    onClose,
    undo,
  });
  if (key) dedupedToastIds.set(key, id);
  trimToastStack(options.position ?? DEFAULT_POSITION);
}

function findDedupedToast(key: string | undefined) {
  if (!key) return undefined;
  const id = dedupedToastIds.get(key);
  if (id && trackedToasts.has(id)) return id;
  if (id) dedupedToastIds.delete(key);
  return undefined;
}

function settlePromiseToast(id: string, duration: number | null, state: ToastState) {
  const tracked = trackedToasts.get(id);
  if (!tracked) return;
  tracked.persistent = duration === null;
  tracked.priority = priorityFor(state);
  trimToastStack(tracked.position);
}

let toastSequence = 0;

function nextToastId() {
  toastSequence += 1;
  // Sileo keys dismissal timers by id + instanceId; reusing the default id would share a timeline.
  return `hackos-toast-${Date.now()}-${toastSequence}`;
}

let UndoLabel: ComponentType<{ label: string }> | null = null;

/** `Providers` gives the drawing of the Undo button, so this module imports no component. */
export function setUndoLabel(component: ComponentType<{ label: string }>) {
  UndoLabel = component;
}

/** Sileo renders the title as children, but types it as text. */
function undoLabel(label: string) {
  return UndoLabel ? (createElement(UndoLabel, { label }) as unknown as string) : label;
}

function withButton(options: ToastOptions, id: string): Omit<SileoOptions, "type"> {
  const {
    action: givenAction,
    undo,
    title,
    compactTitle: _compactTitle,
    onClose: _onClose,
    ...given
  } = options;
  const action: ToastAction | undefined = undo
    ? { label: translateMessage(currentLanguage(), "undo"), onClick: undo }
    : givenAction;
  const rest = undo ? { ...given, duration: UNDO_MS } : given;
  return {
    ...(title ? { title } : {}),
    ...rest,
    ...(action
      ? {
          // Actions must be discoverable without hover, including on touch.
          autopilot: rest.autopilot ?? { expand: 150, collapse: 60_000 },
          duration: rest.duration === undefined ? null : rest.duration,
          button: {
            title: undo ? undoLabel(action.label) : action.label,
            onClick: () => {
              // Sileo leaves the toast open, so an Undo could run twice.
              if (!action.keepsToast) dismissToast(id);
              action.onClick();
            },
          },
        }
      : {}),
  };
}

function normalizeMessage(
  message: ToastMessage,
  options: ToastOptions | undefined,
  id: string,
): SileoOptionsWithId {
  const { title, description, ...rest } = options ?? {};
  const isTextMessage = typeof message === "string";
  const resolvedTitle = title ?? (isTextMessage ? message : undefined);
  const resolvedDescription =
    description ??
    (title && isTextMessage && message !== title ? message : isTextMessage ? undefined : message);

  return {
    id,
    ...withButton(rest, id),
    ...(resolvedTitle ? { title: resolvedTitle } : {}),
    ...(resolvedDescription !== undefined ? { description: resolvedDescription } : {}),
  };
}

function normalizePromiseContent(
  content: ToastPromiseContent,
  id: string,
  defaultDuration?: number | null,
  state: ToastState | "loading" = "loading",
): SileoOptionsWithId {
  const options = { id, ...withButton(content, id) };
  const spilled = spillLongTitle(state, options, content.compactTitle);
  if (state === "error" || (state === "action" && content.duration === undefined))
    options.duration = null;
  const hasExpandableContent = Boolean(options.description) || Boolean(options.button);
  if (hasExpandableContent && options.autopilot === undefined && !spilled)
    options.autopilot = false;
  if (options.duration === undefined && defaultDuration !== undefined) {
    options.duration = defaultDuration;
  }
  return options;
}

function currentLanguage(): Language {
  if (typeof document === "undefined") return "es";
  return isLanguage(document.documentElement.lang) ? document.documentElement.lang : "es";
}

function spillLongTitle(
  method: ToastState | "loading",
  options: SileoOptionsWithId,
  compactTitle?: string,
) {
  if (typeof options.title !== "string" || titleFits(options.title)) return false;
  const longText = options.title;
  const titleKey =
    method === "error"
      ? "actionFailedGeneric"
      : method === "loading"
        ? "loading"
        : method === "success"
          ? "done"
          : "batchResultTitle";
  options.title = compactTitle ?? translateMessage(currentLanguage(), titleKey);
  options.description =
    options.description === undefined
      ? longText
      : typeof options.description === "string"
        ? `${longText}\n\n${options.description}`
        : createElement("div", null, createElement("p", null, longText), options.description);
  if (options.autopilot === undefined) options.autopilot = { expand: 150, collapse: 60_000 };
  if (options.duration === undefined) options.duration = 8_000;
  return true;
}

function show(
  method: "success" | "error" | "warning" | "info",
  message: ToastMessage,
  options?: ToastOptions,
) {
  const id = nextToastId();
  const sileoOptions = normalizeMessage(message, options, id);
  const spilled = spillLongTitle(method, sileoOptions, options?.compactTitle);
  if (method === "error") sileoOptions.duration = null;
  const key = dedupeKey(method, sileoOptions);
  const existingId = findDedupedToast(key);
  if (existingId) return existingId;
  const hasExpandableContent = Boolean(sileoOptions.description) || Boolean(sileoOptions.button);
  if (hasExpandableContent && sileoOptions.autopilot === undefined && !spilled) {
    sileoOptions.autopilot = false;
  }
  if (sileoOptions.duration === undefined) sileoOptions.duration = DEFAULT_DURATIONS[method];

  const result = sileo[method](sileoOptions);
  trackToast(result, sileoOptions, method, key, options);
  return result;
}

function showLoading(message: ToastMessage, options?: ToastOptions) {
  const id = nextToastId();
  const sileoOptions = {
    ...normalizeMessage(message, options, id),
    type: "loading",
    duration: options?.duration === undefined ? null : options.duration,
  } satisfies SileoOptionsWithId;
  spillLongTitle("loading", sileoOptions, options?.compactTitle);
  const result = sileo.show(sileoOptions);
  trackToast(result, sileoOptions, "loading", undefined, options);
  return result;
}

function showAction(message: ToastMessage, options?: ToastOptions) {
  const id = nextToastId();
  const sileoOptions = normalizeMessage(message, options, id);
  const spilled = spillLongTitle("action", sileoOptions, options?.compactTitle);
  if (options?.duration === undefined && !options?.undo) sileoOptions.duration = null;
  if (sileoOptions.autopilot === undefined && !spilled) sileoOptions.autopilot = false;
  if (sileoOptions.duration === undefined) sileoOptions.duration = DEFAULT_DURATIONS.action;
  const result = sileo.action(sileoOptions);
  trackToast(result, sileoOptions, "action", undefined, options);
  return result;
}

function showIcon(message: ToastMessage, options: ToastIconOptions) {
  const id = nextToastId();
  const sileoOptions = normalizeMessage(message, options, id);
  const spilled = spillLongTitle("success", sileoOptions, options.compactTitle);
  const hasExpandableContent = Boolean(sileoOptions.description) || Boolean(sileoOptions.button);
  if (hasExpandableContent && sileoOptions.autopilot === undefined && !spilled)
    sileoOptions.autopilot = false;
  if (sileoOptions.duration === undefined) sileoOptions.duration = DEFAULT_DURATIONS.success;

  const result = sileo.show({ ...sileoOptions, icon: options.icon });
  trackToast(
    result,
    { ...sileoOptions, position: options.position },
    "success",
    undefined,
    options,
  );
  return result;
}

function showPromise<T>(
  promise: Promise<T> | (() => Promise<T>),
  options: ToastPromiseOptions<T>,
  /** An open toast that becomes this one. */
  id = nextToastId(),
) {
  const resolve = <TValue>(
    content: ToastPromiseContent | ((value: TValue) => ToastPromiseContent),
    value: TValue,
  ) => (typeof content === "function" ? content(value) : content);
  let settledDuration: number | null | undefined;
  const normalizeResult = (content: ToastPromiseContent, state: ToastState) => {
    const normalized = normalizePromiseContent(
      { compactTitle: options.compactTitle, ...content },
      id,
      DEFAULT_DURATIONS[state],
      state,
    );
    settledDuration = normalized.duration;
    return normalized;
  };
  const nativeOptions: NativePromiseOptions<T> = {
    position: options.position,
    loading: {
      ...normalizePromiseContent({ compactTitle: options.compactTitle, ...options.loading }, id),
      duration: null,
    },
    success: (value) => normalizeResult(resolve(options.success, value), "success"),
    error: (error) => {
      const content = resolve(options.error, error);
      const compactTitle = content.compactTitle ?? options.compactTitle;
      return normalizeResult(
        compactTitle
          ? {
              ...content,
              compactTitle,
              title:
                error instanceof Error &&
                !(error instanceof ApiError) &&
                !(error instanceof RequestTimeoutError)
                  ? error.message
                  : content.title,
            }
          : content,
        "error",
      );
    },
    ...(options.action
      ? {
          action: (value: T) => normalizeResult(resolve(options.action!, value), "action"),
        }
      : {}),
  };
  const result = sileo.promise(promise, nativeOptions);
  trackToast(id, nativeOptions.loading, "loading");

  void result.then(
    () => {
      const state: ToastState = options.action ? "action" : "success";
      settlePromiseToast(
        id,
        settledDuration === undefined ? DEFAULT_DURATIONS[state] : settledDuration,
        state,
      );
    },
    () => {
      settlePromiseToast(
        id,
        settledDuration === undefined ? DEFAULT_DURATIONS.error : settledDuration,
        "error",
      );
    },
  );
  return result;
}

interface ToastApi {
  (message: ToastMessage, options?: ToastOptions): string;
  success: ToastMethod;
  error: ToastErrorMethod;
  warning: ToastMethod;
  info: ToastMethod;
  loading: ToastMethod;
  action: ToastMethod;
  icon: ToastIconMethod;
  promise: <T>(
    promise: Promise<T> | (() => Promise<T>),
    options: ToastPromiseOptions<T>,
  ) => Promise<T>;
  dismiss: typeof sileo.dismiss;
  clear: typeof sileo.clear;
}

export const toast: ToastApi = Object.assign(
  (message: ToastMessage, options?: ToastOptions) => show("info", message, options),
  {
    success: (message: ToastMessage, options?: ToastOptions) => show("success", message, options),
    error: (message: ToastMessage, compactTitleOrOptions?: string | ErrorToastOptions) =>
      show(
        "error",
        message,
        typeof compactTitleOrOptions === "string"
          ? { compactTitle: compactTitleOrOptions }
          : compactTitleOrOptions,
      ),
    warning: (message: ToastMessage, options?: ToastOptions) => show("warning", message, options),
    info: (message: ToastMessage, options?: ToastOptions) => show("info", message, options),
    loading: showLoading,
    action: showAction,
    icon: showIcon,
    promise: <T>(promise: Promise<T> | (() => Promise<T>), options: ToastPromiseOptions<T>) =>
      showPromise(promise, options),
    dismiss: dismissToast,
    clear: (position?: SileoPosition) => {
      clearTrackedToasts(position);
      return sileo.clear(position);
    },
  },
);

function errorDescription(error: unknown, title: string): string | undefined {
  if (error instanceof ApiError || error instanceof RequestTimeoutError) {
    // Never show the English server message (#1013): resolve the reason in
    // the active language, or keep just the caller's localized title.
    const lang = document.documentElement.lang;
    const language: Language = isLanguage(lang) ? lang : "es";
    return (
      apiErrorCopy(error, (key, values) => translateMessage(language, key, values)) ?? undefined
    );
  }
  return error instanceof Error && error.message !== title ? error.message : undefined;
}

interface ToastRetry {
  /** False leaves the toast as it is, when the page now asks for something else first. */
  ready?: () => boolean;
  /** Rejects with the new failure. */
  run: () => Promise<unknown>;
  loading: string;
  success: string;
  /** What to say about a failure when its reason alone is not enough. */
  describe?: (error: unknown) => string | undefined;
}

function errorContent(error: unknown, title: string, options: ErrorToastOptions) {
  return options.description !== undefined
    ? {
        title: options.compactTitle ?? title,
        description: options.description,
        autopilot: options.autopilot ?? { expand: 150, collapse: 60_000 },
      }
    : {
        title: errorDescription(error, title) ?? title,
        compactTitle: options.compactTitle ?? title,
      };
}

/**
 * Keeps the server's recovery detail under a localized title. With `retry`, a failure that can
 * pass on another try offers it, and that same toast goes on to say how the new try went (R038).
 */
export function showErrorToast(
  error: unknown,
  title: string,
  { retry, ...options }: ErrorToastOptions & { retry?: ToastRetry } = {},
) {
  let id = "";
  const contentFor = (failure: unknown): ToastPromiseError => {
    const description = retry?.describe?.(failure) ?? options.description;
    return {
      ...options,
      ...errorContent(failure, title, { ...options, description }),
      ...(retry && canRetry(failure) ? { action: retryAction() } : {}),
    };
  };
  const retryAction = (): ToastAction => {
    let started = false;
    return {
      label: translateMessage(currentLanguage(), "retry"),
      keepsToast: true,
      onClick: () => {
        // The button outlives the press while the toast folds.
        if (started || !retry || retry.ready?.() === false) return;
        started = true;
        void showPromise(
          retry.run,
          {
            position: options.position,
            loading: { title: retry.loading },
            success: { title: retry.success },
            error: contentFor,
          },
          id,
        );
      },
    };
  };
  const { title: message, ...content } = contentFor(error);
  id = toast.error(
    message,
    content.description === undefined ? content : { ...content, title: message },
  );
  return id;
}
