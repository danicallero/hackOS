import "./profile-page-mocks";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, Platform, StyleSheet, View } from "react-native";
import { DetailBar, DetailHeading, DetailPage } from "@/components/detail-page";
import { type } from "@/theme";
import { renderMobile } from "./render";

const mockSetOptions = jest.fn();
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
  useRoute: () => ({ key: "detail" }),
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true }),
}));

const page = (props: { onRefresh?: () => Promise<unknown>; pane?: boolean } = {}) => (
  <DetailPage
    testID="page"
    title="Proba"
    subtitle="Draft"
    backdrop={<View />}
    hero={null}
    onRefresh={props.onRefresh}
    pane={props.pane ? { top: 8, paddingRight: 0, bleedRight: 0 } : undefined}
  >
    <DetailHeading title="Proba" />
  </DetailPage>
);
const scrollTo = (y: number) =>
  act(async () => {
    fireEvent.scroll(screen.getByTestId("page"), { nativeEvent: { contentOffset: { x: 0, y } } });
  });

describe("the page of a company, challenge, project and activity (H16, H44, H45, H48, #1935)", () => {
  it("starts under the bar with the name at the screen title's size", async () => {
    await renderMobile(page(), { insets: { top: 59 } });
    const content = StyleSheet.flatten(screen.getByTestId("page").props.contentContainerStyle);
    expect(content.paddingTop).toBe(59 + 56);
    const name = StyleSheet.flatten(screen.getByRole("header", { name: "Proba" }).props.style);
    expect(name.fontSize).toBe(type.title.fontSize);
  });

  it("adds the bar title once the page has scrolled, never at rest", async () => {
    await renderMobile(page());
    expect(screen.queryByText("Draft", { includeHiddenElements: true })).toBeNull();
    await scrollTo(200);
    expect(screen.getAllByText("Draft", { includeHiddenElements: true }).length).toBeGreaterThan(0);
    await scrollTo(0);
    expect(screen.queryByText("Draft", { includeHiddenElements: true })).toBeNull();
  });

  it("starts under the host's bar beside a list, and still names itself in it", async () => {
    await renderMobile(page({ pane: true }));
    expect(screen.queryByTestId("bar-title", { includeHiddenElements: true })).toBeNull();
    await scrollTo(200);
    expect(screen.getByTestId("bar-title", { includeHiddenElements: true })).toBeTruthy();
    const content = StyleSheet.flatten(screen.getByTestId("page").props.contentContainerStyle);
    expect(content.paddingTop).toBe(8);
  });

  it("starts its bar title on the line of its content, since the window's controls are over the list", async () => {
    const pad = jest.spyOn(Platform as { isPad: boolean }, "isPad", "get").mockReturnValue(true);
    const [window, display] = [Dimensions.get("window"), Dimensions.get("screen")];
    const metrics = { scale: 2, fontScale: 1 };
    await act(async () =>
      Dimensions.set({
        window: { ...metrics, width: 1000, height: 700 },
        screen: { ...metrics, width: 1366, height: 1024 },
      }),
    );
    await renderMobile(page({ pane: true }));
    await scrollTo(200);
    const line = screen.getByTestId("bar-title", { includeHiddenElements: true }).parent;
    const content = StyleSheet.flatten(screen.getByTestId("page-content").props.style);
    expect(StyleSheet.flatten(line?.props.style).paddingLeft).toBe(content.paddingHorizontal);
    await act(async () => Dimensions.set({ window, screen: display }));
    pad.mockRestore();
  });

  it("stops the refresh spinner when the read fails", async () => {
    const onRefresh = jest.fn(async () => false);
    await renderMobile(page({ onRefresh }));
    const control = () => screen.getByTestId("page").props.refreshControl.props;
    await act(async () => control().onRefresh());
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(control().refreshing).toBe(false);
  });

  it("keeps the route's bar transparent before anything has loaded", async () => {
    await renderMobile(<DetailBar fallback="/" />);
    expect(mockSetOptions).toHaveBeenCalledWith(
      expect.objectContaining({ headerTransparent: true }),
    );
  });
});
