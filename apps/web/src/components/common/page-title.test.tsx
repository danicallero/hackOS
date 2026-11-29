import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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
});
