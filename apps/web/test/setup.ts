import { configure } from "@testing-library/dom";
import { act } from "react";
import { beforeEach } from "vitest";

// H13/H55: DOM-based component tests need the same event boundary as React renderers.
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

configure({
  eventWrapper: (callback) => {
    let result: unknown;
    act(() => {
      result = callback();
    });
    return result;
  },
});

// jsdom has no layout: no test is on a phone unless it says so.
window.matchMedia ??= (query) =>
  Object.assign(new EventTarget(), {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
  }) as MediaQueryList;

// Better Auth keeps the `fetch` it finds when imported, before a test can replace it.
const realFetch = globalThis.fetch;
const lateFetch: typeof fetch = (...args) =>
  (globalThis.fetch === lateFetch ? realFetch : globalThis.fetch)(...args);
globalThis.fetch = lateFetch;
