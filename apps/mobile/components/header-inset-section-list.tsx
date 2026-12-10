import { type ComponentProps, type Ref, useCallback, useLayoutEffect, useRef } from "react";
import { SectionList } from "react-native";

/** H45: keep the scroll position at the bar when its height changes. */
export function HeaderInsetSectionList<Item, Section>({
  topInset,
  ref,
  ...props
}: ComponentProps<typeof SectionList<Item, Section>> & {
  /** Zero leaves insets to UIKit or the content. */
  topInset: number;
  ref?: Ref<SectionList<Item, Section>>;
}) {
  const listRef = useRef<SectionList<Item, Section> | null>(null);
  const initialInset = useRef(topInset).current;
  const offset = useRef(-initialInset);
  const restedInset = useRef(topInset);
  const setRef = useCallback(
    (list: SectionList<Item, Section> | null) => {
      listRef.current = list;
      if (typeof ref === "function") ref(list);
      else if (ref) ref.current = list;
    },
    [ref],
  );
  useLayoutEffect(() => {
    const wasAtTop = offset.current <= -restedInset.current + 2;
    const changed = restedInset.current !== topInset;
    restedInset.current = topInset;
    if (changed && wasAtTop) {
      listRef.current?.getScrollResponder()?.scrollTo({ x: 0, y: -topInset, animated: false });
    }
  }, [topInset]);
  return (
    <SectionList<Item, Section>
      {...props}
      ref={setRef}
      scrollEventThrottle={props.scrollEventThrottle ?? 16}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        props.onScroll?.(event);
      }}
      contentInset={topInset ? { top: topInset, bottom: 0 } : undefined}
      contentOffset={initialInset ? { x: 0, y: -initialInset } : undefined}
    />
  );
}
