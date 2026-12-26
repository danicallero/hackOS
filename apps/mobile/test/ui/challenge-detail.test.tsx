import { screen, waitFor } from "@testing-library/react-native";

jest.mock("expo-router", () => ({
  Link: require("./mock-link").makeLink(() => undefined),
  useLocalSearchParams: () => ({ challengeId: "3" }),
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, push: jest.fn() }),
}));
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/floating-title", () => ({
  ScrollBarTitle: () => null,
  useLargeTitleFade: () => ({}),
  useBarCentreY: () => 69,
  useNameReveal: () => ({
    progress: { value: 0 },
    scrollY: { value: 0 },
    ref: { current: null },
    update: () => {},
    shown: false,
  }),
}));
jest.mock("@/lib/api", () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return { ApiError, apiFetch: jest.fn(() => Promise.resolve({ total: 0 })) };
});
jest.mock("@/lib/use-stream-refresh", () => ({ useStreamRefresh: () => {} }));
jest.mock("@/lib/projects", () => ({
  fetchChallengeDetail: jest.fn(() =>
    Promise.resolve({
      id: 3,
      title: "Open source challenge",
      description: "Build something others can reuse.",
      criteria: "Reuse and clarity",
      prizes: ["A trophy"],
      company: { id: 8, name: "Acme", logoUrl: null, website: "https://acme.test" },
    }),
  ),
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));

import { ChallengeDetailScreen } from "@/components/challenge-detail";
import { ApiError, apiFetch } from "@/lib/api";
import { renderMobile } from "./render";

describe("challenge detail (H45)", () => {
  it("shows the title and company in the header and the brief as open sections", async () => {
    await renderMobile(<ChallengeDetailScreen />);
    expect(await screen.findByText("Open source challenge")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Acme" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "acme.test" })).toBeTruthy();
    expect(screen.getByText("Build something others can reuse.")).toBeTruthy();
    expect(screen.getByText("Reuse and clarity")).toBeTruthy();
    expect(screen.getByText("A trophy")).toBeTruthy();
  });

  it("shows no error while the gallery is closed to the reader (H18)", async () => {
    jest.mocked(apiFetch).mockRejectedValueOnce(new ApiError("gallery closed", 403));
    await renderMobile(<ChallengeDetailScreen />);
    await screen.findByText("Open source challenge");
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/retry/i)).toBeNull();
  });
});
