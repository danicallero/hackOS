import { render, screen } from "@testing-library/react-native";
import { RequestRow } from "@/components/help-desk/rows";
import type { HelpRequest } from "@/lib/help-desk";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key}:${Object.values(params).join()}` : key,
  }),
}));

const symbols: string[] = [];
jest.mock("@/components/symbol", () => {
  const { Text } = require("react-native");
  return {
    SymbolView: ({ name }: { name: string }) => {
      symbols.push(name);
      return <Text>{`symbol:${name}`}</Text>;
    },
  };
});

const request = (over: Partial<HelpRequest>): HelpRequest =>
  ({
    id: 1,
    description: "Build fails",
    location: "Hall B",
    status: "open",
    createdAt: "2026-11-27T10:00:00.000Z",
    queuePosition: null,
    topics: [],
    challenge: null,
    requester: { userId: 7, displayName: "Ada" },
    claim: null,
    resolvedAt: null,
    cancelledAt: null,
    ...over,
  }) as HelpRequest;

beforeEach(() => {
  symbols.length = 0;
});

describe("help request row (H64)", () => {
  it.each([
    ["open", "helpNotClaimed", "hourglass"],
    ["claimed", "helpClaimed", "figure.walk"],
    ["resolved", "helpResolved", "checkmark.circle"],
    ["cancelled", "helpCancelled", "xmark.circle"],
  ] as const)("shows the %s state once, as one symbol and one label", async (status, label, icon) => {
    await render(
      <RequestRow
        own
        request={request({ status, cancelledAt: "2026-11-27T11:00:00.000Z" })}
        onPress={() => {}}
      />,
    );
    expect(screen.getAllByText(label)).toHaveLength(1);
    expect(symbols.filter((name) => name === icon)).toHaveLength(1);
  });

  it("keeps a very long title to two lines inside the row", async () => {
    await render(
      <RequestRow own request={request({ description: "word ".repeat(200) })} onPress={() => {}} />,
    );
    expect(screen.getByText(/^word/).props.numberOfLines).toBe(2);
  });

  it("says the queue position beside the state, with no symbol of its own", async () => {
    await render(<RequestRow own request={request({ queuePosition: 1 })} onPress={() => {}} />);
    expect(screen.getByText("helpNotClaimed, #1")).toBeTruthy();
    expect(symbols).not.toContain("list.number");
    expect(symbols).not.toContain("clock");
  });

  it("never draws the lifebuoy mark on a row", async () => {
    await render(<RequestRow own request={request({})} onPress={() => {}} />);
    await render(<RequestRow request={request({})} onPress={() => {}} />);
    expect(symbols).not.toContain("lifepreserver");
  });

  it("gives others' requests the same line, led by where the requester is", async () => {
    await render(<RequestRow request={request({})} onPress={() => {}} />);
    expect(screen.getByText("helpNotClaimed")).toBeTruthy();
    expect(screen.getByText("Hall B")).toBeTruthy();
  });
});
