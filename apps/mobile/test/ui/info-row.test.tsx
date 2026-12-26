import { fireEvent, screen } from "@testing-library/react-native";
import { InfoRow } from "@/components/native-ui";
import { renderMobile } from "./render";

const mockSymbol = jest.fn();
jest.mock("@/components/symbol", () => ({
  SymbolView: ({ name }: { name: string }) => {
    mockSymbol(name);
    return null;
  },
}));

describe("InfoRow (H55)", () => {
  beforeEach(() => mockSymbol.mockClear());

  it("is a control named by its label and value when it opens something", async () => {
    const press = jest.fn();
    await renderMobile(<InfoRow label="Edition" value="2027" onPress={press} />);
    await fireEvent.press(screen.getByRole("button", { name: "Edition, 2027" }));
    expect(press).toHaveBeenCalledTimes(1);
    expect(mockSymbol).toHaveBeenLastCalledWith("chevron.right");
  });

  it("is only text without an action", async () => {
    await renderMobile(<InfoRow label="Edition" value="2027" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(mockSymbol).not.toHaveBeenCalled();
  });

  it("marks what leaves the app and what opens under it", async () => {
    const { rerender } = await renderMobile(<InfoRow external label="Terms" onPress={() => {}} />);
    expect(screen.getByRole("link", { name: "Terms" })).toBeTruthy();
    expect(mockSymbol).toHaveBeenLastCalledWith("arrow.up.right");

    await rerender(<InfoRow expanded={false} label="Details" onPress={() => {}} />);
    expect(screen.getByRole("button", { name: "Details" })).toBeCollapsed();
    expect(mockSymbol).toHaveBeenLastCalledWith("chevron.down");
  });
});
