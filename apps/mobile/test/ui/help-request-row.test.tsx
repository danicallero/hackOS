import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { HelpGroup, RequestRow } from "@/components/help-desk/rows";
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

/** The line between a row and the one above it. */
function lineOver(row: string) {
  const [line] = screen.getByText(row).parent?.children ?? [];
  const style = typeof line === "string" ? undefined : StyleSheet.flatten(line?.props.style);
  return style?.height === StyleSheet.hairlineWidth ? style : undefined;
}

describe("HelpGroup", () => {
  it("ends the lines of rows with a margin of their own on the page's column (H67)", async () => {
    await render(
      <HelpGroup flush>
        <Text>Morning</Text>
        <Text>Evening</Text>
      </HelpGroup>,
    );
    const pulledOut = StyleSheet.flatten(
      screen.getByText("Evening").parent?.parent?.props.style,
    ).marginHorizontal;
    expect(lineOver("Evening")).toMatchObject({ marginLeft: -pulledOut, marginRight: -pulledOut });
    expect(pulledOut).toBeLessThan(0);
  });

  it("renders a plain header with count and no chevron when not collapsible", async () => {
    await render(
      <HelpGroup title="Helpers" count={3}>
        <Text>Row</Text>
      </HelpGroup>,
    );
    expect(screen.getByRole("header")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Helpers/)).toBeTruthy();
    expect(screen.getByText(/\/ 3/)).toBeTruthy();
    expect(symbols).not.toContain("chevron.right");
  });

  it("toggles rows on press, keeps the count visible, shows a chevron and exposes expanded", async () => {
    const onToggle = jest.fn();
    const { rerender } = await render(
      <HelpGroup title="Claimed" count={2} expanded onToggle={onToggle}>
        <Text>First row</Text>
        <Text>Second row</Text>
      </HelpGroup>,
    );
    const button = screen.getByRole("button", { name: "Claimed, 2" });
    expect(button.props.accessibilityState).toMatchObject({ expanded: true });
    expect(screen.getByText(/\/ 2/)).toBeTruthy();
    expect(screen.getByText("First row")).toBeTruthy();
    expect(lineOver("First row")).toBeUndefined();
    expect(lineOver("Second row")).toMatchObject({ marginLeft: 0, marginRight: 0 });
    expect(symbols).toContain("chevron.right");

    await fireEvent.press(button);
    expect(onToggle).toHaveBeenCalledTimes(1);

    await rerender(
      <HelpGroup title="Claimed" count={2} expanded={false} onToggle={onToggle}>
        <Text>First row</Text>
        <Text>Second row</Text>
      </HelpGroup>,
    );
    expect(
      screen.getByRole("button", { name: "Claimed, 2" }).props.accessibilityState,
    ).toMatchObject({
      expanded: false,
    });
    expect(screen.getByText(/\/ 2/)).toBeTruthy();
    expect(screen.queryByText("First row")).toBeNull();
  });

  it("stays collapsed when mounted collapsed and expands smoothly on toggle", async () => {
    const { rerender } = await render(
      <HelpGroup title="Claimed" count={1} expanded={false} onToggle={jest.fn()}>
        <Text>Hidden row</Text>
      </HelpGroup>,
    );
    expect(
      screen.getByRole("button", { name: "Claimed, 1" }).props.accessibilityState,
    ).toMatchObject({
      expanded: false,
    });
    expect(screen.queryByText("Hidden row")).toBeNull();

    await rerender(
      <HelpGroup title="Claimed" count={1} expanded onToggle={jest.fn()}>
        <Text>Hidden row</Text>
      </HelpGroup>,
    );
    expect(
      screen.getByRole("button", { name: "Claimed, 1" }).props.accessibilityState,
    ).toMatchObject({
      expanded: true,
    });
    expect(screen.getByText("Hidden row")).toBeTruthy();
  });
});
