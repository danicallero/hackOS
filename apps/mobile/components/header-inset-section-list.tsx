import { type ComponentProps, type Ref, useCallback, useEffect, useRef, useState } from "react";
import { SectionList } from "react-native";

/**
 * H45: a SectionList resting below a transparent header through `contentInset`. React Native
 * zeroes a recycled scroll view's inset but keeps its old props, so an unchanged value is never
 * applied again and the first rows rest under the title. Mounting at zero and applying the inset
 * on the next frame makes it a change every time. A list resting at its top follows the inset
 * (the bar's height arrives after the first frame), otherwise the first pinned date would sit
 * over the first row instead of above it.
 */
export function HeaderInsetSectionList<Item, Section>({
  topInset,
  ref,
  ...props
}: ComponentProps<typeof SectionList<Item, Section>> & {
  /** Zero leaves insets to UIKit or the content. */
  topInset: number;
  ref?: Ref<SectionList<Item, Section>>;
}) {
  const [applied, setApplied] = useState(0);
  const listRef = useRef<SectionList<Item, Section> | null>(null);
  const offset = useRef(0);
  const restedInset = useRef(0);
  const setRef = useCallback(
    (list: SectionList<Item, Section> | null) => {
      listRef.current = list;
      if (typeof ref === "function") ref(list);
      else if (ref) ref.current = list;
    },
    [ref],
  );
  useEffect(() => {
    const frame = requestAnimationFrame(() => setApplied(topInset));
    return () => cancelAnimationFrame(frame);
  }, [topInset]);
  useEffect(() => {
    const wasAtTop = offset.current <= -restedInset.current + 2;
    restedInset.current = applied;
    if (applied > 0 && wasAtTop) {
      listRef.current?.getScrollResponder()?.scrollTo({ x: 0, y: -applied, animated: false });
    }
  }, [applied]);
  return (
    <SectionList<Item, Section>
      {...props}
      ref={setRef}
      scrollEventThrottle={props.scrollEventThrottle ?? 16}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        props.onScroll?.(event);
      }}
      contentInset={topInset ? { top: applied, bottom: 0 } : undefined}
      contentOffset={topInset ? { x: 0, y: -applied } : undefined}
    />
  );
}
