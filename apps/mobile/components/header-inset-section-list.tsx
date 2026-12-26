import {
  type ComponentProps,
  type ReactElement,
  type Ref,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { SectionList } from "react-native";

/**
 * H45: keep the scroll position at the bar when its height changes, and restore the inset when
 * UIKit reports a smaller one than asked for (a re-attached scroll view can lose it, which hides the
 * first event under the bar and puts the refresh spinner behind it). React Native only sends changed
 * props, so the value is nudged by a hundredth of a point to be sent again.
 */
const MAX_RESTORES = 3;

/**
 * H45: React Native hands a new list the native scroll view of one that just unmounted, with its inset
 * cleared, and then skips the props equal to the last ones that view had. A thousandth of a point per
 * mount keeps a list remounted by a filter or a sort from asking for the same inset (#1904).
 */
const DISTINCT_MOUNTS = 100;
let mounts = 0;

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
  const [mountInset] = useState(() => (mounts++ % DISTINCT_MOUNTS) / 1000);
  const initialInset = useRef(topInset && topInset + mountInset).current;
  const offset = useRef(-initialInset);
  const restedInset = useRef(topInset);
  const [nudge, setNudge] = useState(false);
  const restores = useRef(0);
  const restoring = useRef(false);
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
    restores.current = 0;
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
        const reported = event.nativeEvent.contentInset?.top;
        const refreshing = (props.refreshControl as ReactElement<{ refreshing?: boolean }> | null)
          ?.props?.refreshing;
        if (
          topInset > 0 &&
          !refreshing &&
          !restoring.current &&
          reported !== undefined &&
          reported < topInset - 0.5 &&
          restores.current < MAX_RESTORES
        ) {
          restores.current += 1;
          restoring.current = true;
          setNudge((value) => !value);
          requestAnimationFrame(() => {
            restoring.current = false;
            if (offset.current < 1) {
              listRef.current
                ?.getScrollResponder()
                ?.scrollTo({ x: 0, y: -topInset, animated: false });
            }
          });
        }
        props.onScroll?.(event);
      }}
      contentInset={
        topInset ? { top: topInset + mountInset + (nudge ? 0.01 : 0), bottom: 0 } : undefined
      }
      contentOffset={initialInset ? { x: 0, y: -initialInset } : undefined}
    />
  );
}
