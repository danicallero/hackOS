import { redirectSystemPath } from "@/app/+native-intent";
import {
  isDestinationLink,
  noteOpenedNotification,
  openedAtDestination,
  resetLaunchDestination,
} from "./launch-destination";
import { notifySignOut } from "./sign-out-events";

beforeEach(resetLaunchDestination);

describe("isDestinationLink", () => {
  it.each([
    "hackos://",
    "hackos:///",
    "/",
    "",
    "https://os.hackudc.com",
    "https://os.hackudc.com/",
    "hackos://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081",
    "hackos://github-callback?status=linked",
    "hackos://discord-callback?code=c&state=s",
  ])("treats %p as a plain opening", (link) => {
    expect(isDestinationLink(link)).toBe(false);
  });

  it.each([
    "hackos://queue",
    "hackos://project",
    "hackos://scan?activity=7",
    "hackos://schedule/21",
    "https://os.hackudc.com/s/AbC123?utm=nfc",
  ])("treats %p as a destination", (link) => {
    expect(isDestinationLink(link)).toBe(true);
  });
});

describe("openedAtDestination", () => {
  it("stays plain when the app opens on its own", () => {
    redirectSystemPath({ path: "hackos:///", initial: true });
    expect(openedAtDestination()).toBe(false);
  });

  it("remembers a system link until sign-out", () => {
    redirectSystemPath({ path: "hackos://queue", initial: true });
    expect(openedAtDestination()).toBe(true);
    void notifySignOut();
    expect(openedAtDestination()).toBe(false);
  });

  it("remembers a tapped notification", () => {
    noteOpenedNotification();
    expect(openedAtDestination()).toBe(true);
  });
});
