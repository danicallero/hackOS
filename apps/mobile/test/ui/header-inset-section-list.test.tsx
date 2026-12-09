import { act, render } from "@testing-library/react-native";
import { createRef } from "react";
import type { SectionList } from "react-native";
import { HeaderInsetSectionList } from "@/components/header-inset-section-list";

async function mount(topInset: number) {
  const ref = createRef<SectionList<string, { data: string[] }>>();
  const view = (inset: number) => (
    <HeaderInsetSectionList
      ref={ref}
      sections={[{ data: ["a"] }]}
      renderItem={() => null}
      topInset={inset}
    />
  );
  const rendered = await render(view(topInset));
  return { ref, view, rerender: rendered.rerender };
}

describe("HeaderInsetSectionList", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("scrolls a list resting at its top to the inset once it arrives late (H4)", async () => {
    const { ref, view, rerender } = await mount(0);
    const scrollTo = jest.fn();
    jest
      .spyOn(ref.current as SectionList<string, { data: string[] }>, "getScrollResponder")
      .mockReturnValue({ scrollTo } as never);
    await rerender(view(96));
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect(scrollTo).toHaveBeenCalledWith({ x: 0, y: -96, animated: false });
  });
});
