import { type ComponentProps, type Ref, useEffect, useState } from "react";
import { SectionList } from "react-native";

/**
 * H45: a SectionList resting below a transparent header through `contentInset`. React Native
 * zeroes a recycled scroll view's inset but keeps its old props, so an unchanged value is never
 * applied again and the first rows rest under the title. Mounting at zero and applying the inset
 * on the next frame makes it a change every time.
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
  useEffect(() => {
    const frame = requestAnimationFrame(() => setApplied(topInset));
    return () => cancelAnimationFrame(frame);
  }, [topInset]);
  return (
    <SectionList<Item, Section>
      {...props}
      ref={ref}
      contentInset={topInset ? { top: applied, bottom: 0 } : undefined}
      contentOffset={topInset ? { x: 0, y: -applied } : undefined}
    />
  );
}
