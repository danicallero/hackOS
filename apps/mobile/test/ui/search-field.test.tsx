import { fireEvent, screen } from "@testing-library/react-native";
import { SearchField } from "@/components/search-field";
import { headerSearchOptions, sheetSearchOptions } from "@/lib/use-header-search";
import { renderMobile } from "./render";

jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

describe("SearchField (H55)", () => {
  it("offers to clear only what was typed, and clears it", async () => {
    const onChange = jest.fn();
    await renderMobile(<SearchField placeholder="find" onChange={onChange} />);
    expect(screen.queryByRole("button", { name: "clear" })).toBeNull();

    await fireEvent.changeText(screen.getByLabelText("find"), "ada");
    await fireEvent.press(screen.getByRole("button", { name: "clear" }));
    expect(onChange.mock.calls).toEqual([["ada"], [""]]);
    expect(screen.getByLabelText("find").props.value).toBe("");
  });

  it("runs from the magnifier only when the search has to be asked for", async () => {
    const onSubmit = jest.fn();
    await renderMobile(
      <SearchField placeholder="name" label="find" onChange={jest.fn()} onSubmit={onSubmit} />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "find" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("the native header's search (H55, R025)", () => {
  it("empties the list when it is cancelled or closed", () => {
    for (const options of [headerSearchOptions, sheetSearchOptions]) {
      const setText = jest.fn();
      const bar = options("find", setText);
      (bar.onCancelButtonPress as () => void)();
      (bar.onClose as () => void)();
      expect(setText.mock.calls).toEqual([[""], [""]]);
    }
  });

  it("is a round button on a page and a field that keeps the bar on a sheet", () => {
    expect(headerSearchOptions("find")).toMatchObject({
      placement: "integratedButton",
      hideWhenScrolling: true,
    });
    expect(sheetSearchOptions("find", jest.fn())).toMatchObject({
      hideNavigationBar: false,
      hideWhenScrolling: false,
    });
  });
});
