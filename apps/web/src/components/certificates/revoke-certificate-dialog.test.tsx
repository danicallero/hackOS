import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { certificatesApi } from "@/lib/certificates";
import { CertificatesPanel } from "./certificates-panel";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const t = (key: string) => key;
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/certificates", async (original) => ({
  ...(await original<typeof import("@/lib/certificates")>()),
  certificatesApi: { ofUser: vi.fn(), revoke: vi.fn(), download: vi.fn() },
}));

let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
});

it("keeps the reason until the certificate is really revoked", async () => {
  vi.mocked(certificatesApi.ofUser).mockResolvedValue({
    certificates: [
      {
        id: 4,
        code: "ABC",
        typeId: 1,
        typeName: "Attendance",
        locale: "en",
        revokedAt: null,
        issuedAt: "2026-12-01T10:00:00.000Z",
        hours: null,
        editionName: null,
      },
    ],
    types: [],
    eligibility: { hours: 0, eligible: false },
    settings: null,
  } as never);
  vi.mocked(certificatesApi.revoke).mockRejectedValueOnce(new Error("offline"));
  await act(async () => root.render(<CertificatesPanel staffUserId={20} />));
  const user = userEvent.setup();
  await act(async () => user.click(node.querySelector<HTMLElement>('[aria-haspopup="menu"]')!));
  const revoke = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].at(-1)!;
  await act(async () => user.click(revoke));
  const dialog = () => document.querySelector('[role="dialog"]');
  await act(async () => user.type(dialog()!.querySelector("input")!, "Issued by mistake{Enter}"));
  expect(certificatesApi.revoke).toHaveBeenCalledWith(4, "Issued by mistake");
  expect(dialog()?.querySelector("input")?.value).toBe("Issued by mistake");

  vi.mocked(certificatesApi.revoke).mockResolvedValueOnce({} as never);
  await act(async () => user.type(dialog()!.querySelector("input")!, "{Enter}"));
  expect(dialog()).toBeNull();
});
