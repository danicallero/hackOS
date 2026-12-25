import { render, screen } from "@testing-library/react-native";
import { Dimensions, Platform, StyleSheet } from "react-native";
import { hairline, Separator } from "@/components/native-ui";
import { countIn } from "../source-files";

afterEach(() => jest.restoreAllMocks());

const growth = (style: ReturnType<typeof hairline>) =>
  (style.transform as { scaleX?: number; scaleY?: number }[] | undefined)?.[0];

it("a line still covers a whole pixel once iOS shrinks the sheet it is in (H55, #1977)", () => {
  for (const width of [375, 402, 440]) {
    jest.spyOn(Dimensions, "get").mockReturnValue({ width, height: 874, scale: 3, fontScale: 1 });
    const sheet = (width - 16) / width;
    for (const drawn of [growth(hairline())?.scaleY, growth(hairline("vertical"))?.scaleX]) {
      expect((drawn ?? 0) * sheet).toBeGreaterThanOrEqual(1);
      // Any thicker and some lines take two pixels.
      expect((drawn ?? 0) * sheet).toBeLessThan(1.005);
    }
  }
});

it("the shared line is that one, and Android's is left alone", async () => {
  await render(<Separator />);
  const line = StyleSheet.flatten(screen.toJSON()?.props.style);
  expect(line).toMatchObject({ height: StyleSheet.hairlineWidth, ...hairline() });
  jest.replaceProperty(Platform, "OS", "android");
  expect(hairline()).toEqual({ height: StyleSheet.hairlineWidth });
});

it("no new line between rows is drawn as a border or by hand (H55, #1977)", () => {
  const byHand = countIn(
    ["app", "components"],
    (tree) =>
      tree.text.match(/(borderTopWidth|borderBottomWidth|\bheight):[^,\n]*hairlineWidth/g)
        ?.length ?? 0,
  );
  // None of these is ever inside a sheet that floats.
  expect(byHand).toEqual({
    "components/activity-scanner-screen.tsx": 1,
    "components/alert-host.tsx": 1,
    "components/app-menu.tsx": 1,
    "components/auth-ui.tsx": 1,
    "components/help-desk/request-screen.tsx": 1,
    "components/help-desk/rows.tsx": 1,
    "components/native-ui.tsx": 1,
    "components/schedule-detail-screen.tsx": 2,
    "components/team-operations-screen.tsx": 1,
  });
});
