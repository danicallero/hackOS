import { act, screen } from "@testing-library/react-native";

/** Pulls the page down, on the first scroll view that has a refresh control. */
export async function pullToRefresh() {
  const [page] = screen.container.queryAll((node) => Boolean(node.props.refreshControl));
  if (!page) throw new Error("No page with pull to refresh");
  await act(async () => page.props.refreshControl.props.onRefresh());
}
