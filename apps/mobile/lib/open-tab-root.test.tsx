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
  "(tabs)/schedule/alerts": Page,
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

function expectQueueAlone() {
  const [, root, , tab] = openStacks(store.state as State);
  expect(root).toEqual(["(tabs)"]);
  expect(router.canDismiss()).toBe(false);
  expect(store.getRouteInfo().pathname).toBe("/queue");
  expect(tab).toEqual(["index"]);
}

describe("opening a tab from a notification (H55)", () => {
  const push = (page: string) => () => router.push(page as Href);
  const changeTab = () => router.navigate("/schedule" as Href);

  it.each<[string, string, (() => void)[]]>([
    ["another tab", "/schedule", []],
    ["the tab itself", "/queue", []],
    ["a page of the tab", "/queue", [push("/queue/invites")]],
    ["a page over the tabs", "/queue", [push("/projects/3")]],
    ["a page over another tab", "/schedule", [push("/projects/3")]],
    ["another tab, left on a page", "/queue", [push("/queue/invites"), changeTab]],
    [
      "a page over another tab, left on a page",
      "/queue",
      [push("/queue/invites"), changeTab, push("/projects/3")],
    ],
  ])("from %s leaves nothing to go back to", async (_name, start, steps) => {
    const view = await renderRouter(app as never, { initialUrl: start });
    for (const step of steps) await act(async () => step());
    await act(async () => openTabRoot("/(tabs)/queue"));
    expectQueueAlone();
    await view.unmount();
  });

  it("opens it from the inbox, whose sheet closes in the same press", async () => {
    const view = await renderRouter(app as never, { initialUrl: "/schedule" });
    await act(async () => router.push("/schedule/alerts" as Href));
    await act(async () => {
      router.dismiss();
      openTabRoot("/(tabs)/queue");
    });
    expectQueueAlone();
    await view.unmount();
  });
});
