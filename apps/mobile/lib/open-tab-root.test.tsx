import { act } from "@testing-library/react-native";
import { type Href, router, Stack, Tabs } from "expo-router";
import { store } from "expo-router/build/global-state/router-store";
import { renderRouter } from "expo-router/testing-library";
import { openTabRoot } from "./open-tab-root";

const Page = () => null;
const app = {
  _layout: () => <Stack />,
  "(tabs)/_layout": () => <Tabs />,
  "(tabs)/schedule/_layout": () => <Stack />,
  "(tabs)/schedule/index": Page,
  "(tabs)/queue/_layout": { default: () => <Stack />, unstable_settings: { anchor: "index" } },
  "(tabs)/queue/index": Page,
  "(tabs)/queue/invites": Page,
  "projects/[id]": Page,
};

interface State {
  index?: number;
  routes: { name: string; state?: State }[];
}
function openStacks(state: State | undefined): string[][] {
  if (!state) return [];
  const route = state.routes[state.index ?? state.routes.length - 1];
  return [state.routes.map(({ name }) => name), ...openStacks(route?.state)];
}

describe("opening a tab from a notification (H55)", () => {
  it.each([
    ["another tab", "/schedule", []],
    ["the tab itself", "/queue", []],
    ["a page of the tab", "/queue", ["/queue/invites"]],
    ["a page over the tabs", "/queue", ["/projects/3"]],
    ["a page over another tab", "/schedule", ["/projects/3"]],
  ])("from %s leaves nothing to go back to", async (_name, start, pages) => {
    const view = await renderRouter(app as never, { initialUrl: start });
    for (const page of pages) await act(async () => router.push(page as Href));
    await act(async () => openTabRoot("/(tabs)/queue"));
    const [, root, , tab] = openStacks(store.state as State);
    expect(root).toEqual(["(tabs)"]);
    expect(tab).toEqual(["index"]);
    await view.unmount();
  });
});
