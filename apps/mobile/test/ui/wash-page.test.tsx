import { screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import { WashPage } from "@/components/wash-page";
import { renderMobile } from "./render";

jest.mock("@/components/navigation", () => ({ useBackMenuTitle: () => {} }));

function Ink({ testID }: { testID: string }) {
  return <Text testID={testID} style={{ color: useInk().label }} />;
}

it("gives its content and its dock the ink of the wash (H55)", async () => {
  await renderMobile(
    <WashPage wash="destructive" title="Page" dock={<Ink testID="dock" />}>
      <Ink testID="content" />
    </WashPage>,
  );
  for (const place of ["content", "dock"])
    expect(screen.getByTestId(place)).toHaveStyle({ color: BACKDROP_INK.label });
});
