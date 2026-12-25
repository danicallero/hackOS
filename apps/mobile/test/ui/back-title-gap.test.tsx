import { screen } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
import { AndroidStackBack } from "@/components/android-stack-back";
import { BACK_TITLE_GAP, LegacyScreenHeader } from "@/components/native-ui";
import { renderMobile } from "./render";

jest.mock("expo-router", () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));

type Spacing = "gap" | "marginRight";

/** The first ancestor of `from` that sets `property`. */
function spacing(from: ReturnType<typeof screen.getByRole> | null, property: Spacing) {
  for (let node = from; node; node = node.parent) {
    const value = StyleSheet.flatten(node.props.style)?.[property];
    if (value !== undefined) return value;
  }
}

it("keeps one distance from Back to the title in both kinds of bar (H55, #1948)", async () => {
  await renderMobile(
    <LegacyScreenHeader
      actions={null}
      cancelLabel="Cancel"
      leading={<View testID="lead" />}
      onCloseSearch={jest.fn()}
      onOpenSearch={jest.fn()}
      onSearchQueryChange={jest.fn()}
      searchLabel="Search"
      searchOpen={false}
      searchPlaceholder="Name"
      searchQuery=""
      title="People"
      topInset={0}
    />,
  );
  expect(spacing(screen.getByTestId("lead").parent, "gap")).toBe(BACK_TITLE_GAP);
  await renderMobile(<AndroidStackBack canGoBack />);
  expect(spacing(screen.getByRole("button"), "marginRight")).toBe(BACK_TITLE_GAP);
});
