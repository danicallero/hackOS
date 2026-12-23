const isCut = (node: Element) => node.scrollWidth > node.clientWidth;

/** docs/ui-standard.md §3: a tooltip never repeats a text that is already read whole. */
export function titleWhenCut(text: string | null | undefined) {
  return {
    onPointerEnter: ({ currentTarget: node }: React.PointerEvent<HTMLElement>) => {
      if (text && [node, ...node.children].some(isCut)) node.title = text;
      else node.removeAttribute("title");
    },
  };
}
