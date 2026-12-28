import { fireEvent, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";

const mockFeedback: Record<string, unknown>[] = [];
jest.mock("@/lib/auth-client", () => ({ getSessionCookie: jest.fn() }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/pressable-feedback", () => {
  const actual = jest.requireActual("@/components/pressable-feedback");
  return {
    ...actual,
    PressableFeedback: (props: Record<string, unknown>) => {
      mockFeedback.push(props);
      return <actual.PressableFeedback {...props} />;
    },
  };
});

import { PageRow } from "@/components/page-section";
import { renderMobile } from "./render";

type Props = Partial<ComponentProps<typeof PageRow>>;

it.each<[string, Props, { feedback: string; flush: boolean }]>([
  ["in a page or a sheet", {}, { feedback: "row", flush: true }],
  ["with a margin of its own", { inset: true }, { feedback: "row", flush: false }],
  ["as a byline, no wider than its text", { compact: true }, { feedback: "opacity", flush: true }],
])("a row %s reacts to touch and opens (H55)", async (_, props, expected) => {
  mockFeedback.length = 0;
  const onPress = jest.fn();
  await renderMobile(<PageRow title="Solventra" onPress={onPress} {...props} />);
  expect(mockFeedback.at(-1)).toMatchObject(expected);
  await fireEvent.press(screen.getByRole("button", { name: "Solventra" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
