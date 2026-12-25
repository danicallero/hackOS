import { screen } from "@testing-library/react-native";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import { ProjectCover } from "@/components/project-cover";
import { renderMobile } from "./render";

jest.mock("@/components/person-avatar", () => ({ useApiImage: () => ({ props: null }) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));

it("keeps the initial between what covers the top and the foot of the cover (H18, H60)", async () => {
  await renderMobile(
    <ProjectCover
      name="SafeWalk"
      uri={null}
      width={264}
      height={332}
      covered={{ top: 56, bottom: 160 }}
    />,
  );
  const initial = screen.getByText("S");
  const { lineHeight = 0 } = StyleSheet.flatten(initial.props.style) as TextStyle;
  const { paddingBottom, paddingTop } = StyleSheet.flatten(
    initial.parent?.props.style,
  ) as ViewStyle;
  expect(paddingBottom).toBe(160);
  expect(paddingTop).toBe(56);
  expect(lineHeight).toBeLessThanOrEqual(332 - 160 - 56);
});

it("gives up the initial when large text covers most of the picture (H18, H60)", async () => {
  await renderMobile(
    <ProjectCover
      name="SafeWalk"
      uri={null}
      width={264}
      height={332}
      covered={{ top: 56, bottom: 259 }}
    />,
  );
  expect(screen.queryByText("S")).toBeNull();
});
