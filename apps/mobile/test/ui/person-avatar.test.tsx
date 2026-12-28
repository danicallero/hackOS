import { act, fireEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { IMAGE_FADE_MS, PersonAvatar } from "@/components/person-avatar";
import { renderMobile } from "./render";

jest.mock("@/lib/api", () => ({ getCurrentSessionCookie: () => "session=abc" }));
jest.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
jest.mock("@/lib/image-tint", () => ({
  prefetchImageTint: jest.fn(),
}));

const HIDDEN = { includeHiddenElements: true };

it("preserves cropped person photos", async () => {
  const view = await renderMobile(
    <PersonAvatar testID="avatar" size={40} uri="https://photo/person.png" />,
  );
  const image = view.getByTestId("avatar-image", { includeHiddenElements: true });
  expect(image.props.contentFit).toBe("cover");
  expect(StyleSheet.flatten(image.props.style).width).toBe(40);
});

it("dissolves the photo over its mascot from the shared in-memory request (#935)", async () => {
  const view = await renderMobile(
    <PersonAvatar testID="avatar" size={40} name="Iria Test" uri="/api/users/9/photo?v=1" />,
  );
  const image = view.getByTestId("avatar-image", { includeHiddenElements: true });
  // The photo dissolves over the assigned fallback.
  expect(StyleSheet.flatten(image.props.style).opacity).toBeUndefined();
  expect(image.props.transition).toEqual({ duration: IMAGE_FADE_MS });
  expect(image.props.cachePolicy).toBe("memory");
  expect(JSON.stringify(image.props.source)).toContain("https://api.test/api/users/9/photo?v=1");
  expect(view.getByTestId("avatar-mascot", HIDDEN)).toBeTruthy();
});

it("sends the session in a header and leaves it out of the cache key (#934)", async () => {
  const view = await renderMobile(
    <PersonAvatar testID="avatar" size={40} name="Ada" uri="/api/users/7/photo?v=abc" />,
  );
  const [source] = view.getByTestId("avatar-image", HIDDEN).props.source;
  expect(source).toEqual(
    expect.objectContaining({
      uri: "https://api.test/api/users/7/photo?v=abc",
      headers: { Cookie: "session=abc" },
    }),
  );
  expect(source.cacheKey).not.toContain("session=abc");
});

it("keeps the mascot when the private photo fails to load (#934)", async () => {
  const view = await renderMobile(
    <PersonAvatar testID="avatar" size={40} name="Grace" uri="/api/users/8/photo" />,
  );
  await act(async () =>
    fireEvent(view.getByTestId("avatar-image", HIDDEN), "error", { nativeEvent: { error: "404" } }),
  );
  expect(view.getByTestId("avatar-mascot", HIDDEN)).toBeTruthy();
  expect(view.queryByTestId("avatar-image", HIDDEN)).toBeNull();
});

it("keeps the signed-in person's own photo on disk (#934)", async () => {
  const view = await renderMobile(
    <PersonAvatar testID="avatar" size={40} name="Ada" uri="/api/users/7/photo" persist />,
  );
  expect(view.getByTestId("avatar-image", HIDDEN).props.cachePolicy).toBe("memory-disk");
});
