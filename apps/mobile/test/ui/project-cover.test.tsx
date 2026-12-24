import { screen } from "@testing-library/react-native";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import { ProjectCover } from "@/components/project-cover";
import { renderMobile } from "./render";

jest.mock("@/components/person-avatar", () => ({ useApiImage: () => ({ props: null }) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));

it("keeps the initial above what covers the foot of the cover (H18, H60)", async () => {
  await renderMobile(
    <ProjectCover name="SafeWalk" uri={null} width={264} height={332} covered={160} />,
  );
  const initial = screen.getByText("S");
  const { lineHeight = 0 } = StyleSheet.flatten(initial.props.style) as TextStyle;
  const { paddingBottom } = StyleSheet.flatten(initial.parent?.props.style) as ViewStyle;
  expect(paddingBottom).toBe(160);
  expect(lineHeight).toBeLessThanOrEqual(332 - 160);
});
