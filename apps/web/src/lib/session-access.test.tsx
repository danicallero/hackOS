import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EDITION_HEADER } from "@hackos/shared/editions";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { expect, it, vi } from "vitest";
import { apiFailure } from "@/test/network";
import { setupScreen } from "@/test/screen";
import { signOut } from "./auth-client";
import { getEventTimeZone } from "./event-time";
import { peekServerState, readServerState, setServerStateIdentity } from "./server-state";
import { useCan, useSessionContext } from "./session";
import { useEventSource } from "./use-event-source";
import { getViewedEdition, setViewedEdition } from "./viewed-edition";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();

function Probe() {
  // A screen stays subscribed after the session ends, so only the session can cut the connection.
  useEventSource(REALTIME_SCOPES.QUEUE, {
    events: [EVENTS.QUEUE_ENTRY_CHANGED],
    onEvent: () => {},
  });
  const { me, can, canAny, isPureApplicant } = useSessionContext();
  const allowed = [
    useCan(CAPABILITIES.USERS_READ) && "useCan users:read",
    useCan(CAPABILITIES.TV_CONTROL) && "useCan tv:control",
    can(CAPABILITIES.USERS_READ) && "can users:read",
    can(CAPABILITIES.TV_CONTROL) && "can tv:control",
    canAny(CAPABILITIES.TV_CONTROL, CAPABILITIES.QUEUE_ADMIN) && "canAny tv or queue",
    isPureApplicant && "only applicant",
  ];
  return <output>{[me?.id ?? "nobody", ...allowed.filter(Boolean)].join(", ")}</output>;
}

const access = () => screen.dom.container.querySelector("output")?.textContent;

it("allows only the capabilities of the session (H8)", async () => {
  await screen.open(<Probe />, [CAPABILITIES.USERS_READ]);
  expect(access()).toBe("1, useCan users:read, can users:read");
});

it("allows everything to the total administrator (H8)", async () => {
  await screen.open(<Probe />, [CAPABILITIES.ADMIN_ALL]);
  expect(access()).toBe(
    "1, useCan users:read, useCan tv:control, can users:read, can tv:control, canAny tv or queue",
  );
});

it("knows who only applied and has no place in the event", async () => {
  await screen.open(<Probe />, [], { hasEventAccess: false });
  expect(access()).toBe("1, only applicant");
});

it("takes new capabilities as soon as the API announces them (H8)", async () => {
  await screen.open(<Probe />);
  await screen.until(() => expect(screen.net.streams()).not.toHaveLength(0));
  screen.net.reply("GET /api/me", {
    id: 1,
    language: "en",
    capabilities: [CAPABILITIES.TV_CONTROL],
    hasEventAccess: true,
  });
  screen.net.emit(REALTIME_SCOPES.PERSONAL, EVENTS.USER_SESSION_CHANGED);
  await screen.shows("can tv:control");
});

it("reads the session again for the edition the person picks", async () => {
  await screen.open(<Probe />);
  screen.net.reply("GET /api/me", {
    id: 1,
    language: "en",
    capabilities: ["users:read"],
    hasEventAccess: true,
  });
  setViewedEdition("edition-2025");
  await screen.until(() => expect(access()).toBe("1, useCan users:read, can users:read"));
  expect(screen.net.requests("GET /api/me").at(-1)?.headers.get(EDITION_HEADER)).toBe(
    "edition-2025",
  );
});

const PRIVATE = ["users", "private-list"];

async function openWithPrivateData() {
  await screen.open(<Probe />, [CAPABILITIES.USERS_READ], { eventTimezone: "Asia/Tokyo" });
  setViewedEdition("edition-2025");
  await screen.until(() => expect(screen.net.requests("GET /api/me")).toHaveLength(2));
  await readServerState(PRIVATE, async () => ["sample@example.test"]);
  await screen.until(() =>
    expect(screen.net.streams().some((stream) => !stream.signal.aborted)).toBe(true),
  );
  expect(getEventTimeZone()).toBe("Asia/Tokyo");
}

async function expectNothingLeft() {
  await screen.shows("nobody");
  expect(peekServerState(PRIVATE)).toBeUndefined();
  setServerStateIdentity(1);
  expect(peekServerState(PRIVATE)).toBeUndefined();
  expect(getViewedEdition()).toBeNull();
  expect(screen.net.streams().every((stream) => stream.signal.aborted)).toBe(true);
}

it("leaves no data, edition or live connection after signing out", async () => {
  await openWithPrivateData();
  await signOut();
  await expectNothingLeft();
  expect(screen.net.requests("POST /api/auth/sign-out")).toHaveLength(1);
});

it("leaves no data, edition or live connection when the session expires (401)", async () => {
  await openWithPrivateData();
  screen.net.reply("GET /api/me", () => apiFailure(401, "unauthorized"));
  screen.net.emit(REALTIME_SCOPES.PERSONAL, EVENTS.USER_SESSION_CHANGED);
  await expectNothingLeft();
  expect(screen.net.writes()).toEqual([]);
});
