import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  replace: vi.fn(),
  search: "",
  manages: false,
  rep: true,
  mine: { data: [{ id: 7 }] as { id: number }[] | null, error: null as Error | null },
}));
const router = { replace: state.replace };
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "7" }),
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@/lib/session", () => ({
  useCan: () => state.manages,
  useSessionContext: () => ({ me: { isSponsorRep: state.rep } }),
}));
vi.mock("@/hooks/use-my-enterprises", () => ({ useMyEnterprises: () => state.mine }));
vi.mock("@/components/common/page-layout", () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/common/skeletons", () => ({ SkeletonRecord: () => "loading" }));
vi.mock("./enterprise-detail", () => ({ EnterpriseDetail: () => "record" }));

import EnterprisePage from "./page";

let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  Object.assign(state, { search: "", manages: false, rep: true });
  state.mine = { data: [{ id: 7 }], error: null };
  state.replace.mockClear();
  node = document.createElement("div");
  root = createRoot(node);
});
afterEach(() => act(() => root.unmount()));
const open = () => act(async () => root.render(<EnterprisePage />));

it("sends a representative to their company in the portal, on the same section (H73)", async () => {
  state.search = "tab=members";
  await open();
  expect(state.replace).toHaveBeenCalledWith(
    "/sponsor-logistics?tab=company&company=7&section=members",
  );
  expect(node.textContent).toBe("loading");
});

it("waits to know which companies are theirs", async () => {
  state.mine = { data: null, error: null };
  await open();
  expect(state.replace).not.toHaveBeenCalled();
  expect(node.textContent).toBe("loading");
});

it.each([
  ["a manager who also represents it", { manages: true }],
  ["a representative of another company", { mine: { data: [{ id: 8 }], error: null } }],
])("keeps the record for %s", async (_, change) => {
  Object.assign(state, change);
  await open();
  expect(state.replace).not.toHaveBeenCalled();
  expect(node.textContent).toBe("record");
});
