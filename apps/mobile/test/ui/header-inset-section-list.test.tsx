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
  return { ref, view, ...rendered };
}

describe("HeaderInsetSectionList", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("mounts with the inset and offset already in place (H45)", async () => {
    const { ref } = await mount(96);
    expect(ref.current?.props.contentInset).toEqual({ top: expect.closeTo(96, 0), bottom: 0 });
    expect(ref.current?.props.contentOffset).toEqual({ x: 0, y: expect.closeTo(-96, 0) });
  });

  it("asks for a new inset and offset on every mount, so a recycled scroll view applies them (H45)", async () => {
    const first = await mount(96);
    const before = first.ref.current?.props;
    await first.unmount();
    const second = await mount(96);
    const after = second.ref.current?.props;
    expect(after?.contentInset).not.toEqual(before?.contentInset);
    expect(after?.contentOffset).not.toEqual(before?.contentOffset);
  });

  it("keeps a scrolled list in place when the bar height changes", async () => {
    const { ref, view, rerender } = await mount(96);
    const scrollTo = jest.fn();
    jest
      .spyOn(ref.current as SectionList<string, { data: string[] }>, "getScrollResponder")
      .mockReturnValue({ scrollTo } as never);
    await act(async () =>
      ref.current?.props.onScroll?.({ nativeEvent: { contentOffset: { x: 0, y: 200 } } } as never),
    );
    await rerender(view(120));
    expect(scrollTo).not.toHaveBeenCalled();
    expect(ref.current?.props.contentOffset).toEqual({ x: 0, y: expect.closeTo(-96, 0) });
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

  it("restores an inset UIKit reports smaller than the bar, once per loss (H45)", async () => {
    const { ref } = await mount(96);
    const asked = (ref.current?.props.contentInset as { top: number }).top;
    const scrollTo = jest.fn();
    jest
      .spyOn(ref.current as SectionList<string, { data: string[] }>, "getScrollResponder")
      .mockReturnValue({ scrollTo } as never);
    const lost = {
      nativeEvent: { contentOffset: { x: 0, y: 0 }, contentInset: { top: 0 } },
    } as never;
    await act(async () => ref.current?.props.onScroll?.(lost));
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect((ref.current?.props.contentInset as { top: number } | undefined)?.top).toBeGreaterThan(
      asked,
    );
    expect(scrollTo).toHaveBeenCalledWith({ x: 0, y: -96, animated: false });
  });
});
