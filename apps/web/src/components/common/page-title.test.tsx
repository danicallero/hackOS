import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

import { PageTitle } from "./page-title";

describe("PageTitle (#1479)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    for (const title of document.querySelectorAll("title")) title.remove();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("never creates a second <title> before the streamed metadata title exists", async () => {
    act(() => root.render(<PageTitle title="Sign in" />));
    expect(document.querySelectorAll("title")).toHaveLength(0);

    const streamed = document.createElement("title");
    streamed.textContent = "hackOS";
    document.head.append(streamed);
    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelectorAll("title")).toHaveLength(1);
    expect(document.title).toBe("Sign in | hackOS");
  });

  it("restores a title with repeated whitespace once when metadata streams in late", async () => {
    document.head.append(document.createElement("title"));
    const native = Object.getOwnPropertyDescriptor(Document.prototype, "title");
    let writes = 0;
    // Capped: an endless observer loop would otherwise hang the test runner.
    vi.spyOn(document, "title", "set").mockImplementation((value) => {
      writes += 1;
      if (writes <= 10) native?.set?.call(document, value);
    });

    act(() => root.render(<PageTitle title={"Ana \t Example\n Surname"} />));
    writes = 0;
    const streamed = document.querySelector("title");
    if (streamed) streamed.textContent = "hackOS";
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve));
    });

    expect(writes).toBe(1);
    expect(document.title).toBe("Ana Example Surname | hackOS");
    vi.restoreAllMocks();
  });
});
