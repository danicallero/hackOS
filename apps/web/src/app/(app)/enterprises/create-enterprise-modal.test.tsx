import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateEnterpriseModal } from "./create-enterprise-modal";

const apiMocks = vi.hoisted(() => ({ post: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { post: apiMocks.post }, apiUpload: apiMocks.upload }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as typeof globalThis & { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  StubResizeObserver as unknown as typeof ResizeObserver;

describe("CreateEnterpriseModal (H44)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
    vi.clearAllMocks();
  });

  it("submits a new company with only its name filled", async () => {
    apiMocks.post.mockResolvedValue({ id: 4, name: "Acme" });
    const onCreated = vi.fn();
    await act(async () => {
      root.render(<CreateEnterpriseModal open onOpenChange={() => {}} onCreated={onCreated} />);
    });
    const user = userEvent.setup({ document });
    const name = document.querySelector<HTMLInputElement>("#create-enterprise-form input");
    if (!name) throw new Error("name input missing");
    await user.type(name, "Acme");
    const submit = document.querySelector<HTMLButtonElement>(
      'button[type="submit"][form="create-enterprise-form"]',
    );
    if (!submit) throw new Error("submit button missing");
    await user.click(submit);

    expect(apiMocks.post).toHaveBeenCalledWith(
      "/api/enterprises",
      expect.objectContaining({ name: "Acme", kind: "sponsor", visibility: "hidden" }),
    );
    expect(onCreated).toHaveBeenCalledWith({ id: 4, name: "Acme" });
  });
});
