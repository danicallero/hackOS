import { REALTIME_SCOPES } from "@hackos/shared/events";
import { getByRole } from "@testing-library/dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tabs } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import type { UserDetail } from "@/lib/types";
import { RequestForm } from "./help-desk/requests/request-form";
import { CompanyCollection } from "./people/company-collection";
import { GrantRulesPanel } from "./permissions/grant-rules-panel";
import { ProjectFormSection } from "./projects/settings/project-form-section";
import { EventConfigProvider } from "./settings/event/event-config-context";
import { NotificationsTab } from "./settings/event/notifications-tab";
import { WalletRuntimeEditor } from "./settings/event/wallet-runtime-editor";
import { ShirtSizesManager } from "./settings/libraries/shirt-sizes-manager";
import { ActiveDevices } from "./settings/profile/active-devices";
import { DangerZone } from "./settings/profile/danger-zone";
import { PermissionsTab } from "./users/[id]/permissions-tab";
import { PresenceSection } from "./users/[id]/presence-tab";
import { ProfileHeader } from "./users/[id]/profile-header";
import { QrTab } from "./users/[id]/qr-tab";
import { RsvpSection } from "./users/[id]/rsvp-section";
import { InvitationsScreen } from "./users/invitations-tab";
import ReviewAccountsPage from "./users/review-accounts/page";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn() },
}));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "en" };
  return {
    ...(await importOriginal<typeof import("@/lib/i18n")>()),
    useLocale: () => locale,
  };
});
vi.mock("@/lib/session", () => ({
  useCan: () => true,
  useMe: () => ({ id: 1 }),
  useSessionContext: () => ({ me: { id: 1 }, canAny: () => true }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
const subscriptions = vi.hoisted(() => new Map<string, () => void>());
vi.mock("@/lib/use-event-source", () => ({
  useEventSource: (scope: string, options: { enabled?: boolean; onEvent: () => void }) => {
    if (options.enabled !== false) subscriptions.set(scope, options.onEvent);
    return { connected: true };
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const noop = () => {};
const user = {
  id: 2,
  name: "Example",
  surname: "Staff",
  roles: [],
  capabilities: [],
} as unknown as UserDetail;
const get = vi.mocked(api.get);

beforeEach(() => {
  resetServerStateForTests();
  subscriptions.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: noop,
    removeEventListener: noop,
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  get.mockImplementation(async (path) => {
    switch (path) {
      case "/api/event":
        return { timezone: "UTC", shirtSizes: ["S"] };
      case "/api/event/wallet":
        return { artwork: {}, artworkDefaults: {} };
      case "/api/enterprises":
      case "/api/users/2/enterprises":
        return { enterprises: [] };
      case "/api/projects/form":
        return { template: [], sections: [] };
      case "/api/presence/timeline/2":
        return { windows: [], signals: [], conflicts: [], activities: [] };
      case "/api/invites/directory":
        return {
          items: [],
          total: 0,
          counts: { all: 0, active: 0, expired: 0, used: 0, withdrawn: 0, exhausted: 0 },
        };
      case "/api/helpdesk/topics":
        return { topics: [] };
      case "/api/helpdesk/challenges":
        return { challenges: [] };
      case "/api/users/2/rsvps":
        return { items: [] };
      case "/api/me/diary/sponsors":
        return { total: 0, collected: 0, items: [] };
      case "/api/notifications/automation":
        return { scheduleRemindersEnabled: true, scheduleReminderLeadMinutes: 15 };
      case "/api/live-activities/settings": {
        const timing = { value: 60, default: 60, custom: false };
        return {
          maxConcurrent: 2,
          leadMinutes: 15,
          defaultLeadMinutes: 15,
          timings: {
            deadlineLead: timing,
            deadlineClosing: timing,
            accreditationLead: timing,
            accreditationTail: timing,
          },
          roles: [],
          kinds: [],
        };
      }
      case "/api/admin/review-fixtures":
        return { generation: 1, accounts: [] };
      default:
        return [];
    }
  });
});

afterEach(() => {
  get.mockReset();
  vi.unstubAllGlobals();
});

describe("settled requests across screen remounts (#1503)", () => {
  it.each<[string, () => ReactElement, string[], string?]>([
    [
      "event settings",
      () => (
        <EventConfigProvider>
          <div />
        </EventConfigProvider>
      ),
      ["/api/event"],
    ],
    [
      "project form settings",
      () => <ProjectFormSection onDirtyChange={noop} />,
      ["/api/projects/form"],
    ],
    ["staff account QR", () => <QrTab user={user} />, ["/api/users/2/ticket"]],
    ["staff presence", () => <PresenceSection userId={2} />, ["/api/presence/timeline/2"]],
    ["shirt sizes", () => <ShirtSizesManager />, ["/api/event"]],
    [
      "wallet settings",
      () => (
        <Tabs value="artwork">
          <WalletRuntimeEditor
            view="artwork"
            onInvalid={() => {}}
            registerSave={noop}
            onDirtyChange={noop}
            onSave={noop}
            pending={false}
          />
        </Tabs>
      ),
      ["/api/event/wallet"],
    ],
    ["active devices", () => <ActiveDevices />, ["/api/auth/list-sessions"]],
    [
      "event notifications",
      () => <NotificationsTab onDirtyChange={noop} />,
      ["/api/notifications/automation", "/api/live-activities/settings"],
    ],
    ["staff attendance answers", () => <RsvpSection userId={2} />, ["/api/users/2/rsvps"]],
    ["company collection", () => <CompanyCollection />, ["/api/me/diary/sponsors"]],
    ["profile removal", () => <DangerZone />, ["/api/me/removal-eligibility"]],
    [
      "staff removal",
      () => <ProfileHeader user={user} onPhotoChanged={noop} facts={null} />,
      ["/api/users/2/removal-eligibility"],
    ],
    [
      "staff memberships",
      () => <PermissionsTab user={user} onChanged={noop} />,
      ["/api/users/2/enterprises", "/api/enterprises"],
    ],
    ["invitations", () => <InvitationsScreen />, ["/api/invites/directory"]],
    [
      "invitation composer",
      () => <InvitationsScreen />,
      ["/api/invites/enterprise-options"],
      "inviteUser",
    ],
    ["review accounts", () => <ReviewAccountsPage />, ["/api/admin/review-fixtures"]],
    ["grant rule editor", () => <GrantRulesPanel />, ["/api/role-grant-rules", "/api/enterprises"]],
    [
      "help request form",
      () => <RequestForm onSaved={noop} />,
      ["/api/helpdesk/topics", "/api/helpdesk/challenges"],
    ],
  ])("%s requests each resource once", async (_name, screen, paths, openButton) => {
    const container = document.createElement("div");
    document.body.append(container);
    let root = createRoot(container);
    try {
      await act(async () => root.render(screen()));
      if (openButton) {
        await act(async () => getByRole(container, "button", { name: openButton }).click());
      }
      for (const path of paths) {
        expect(get.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
      }
      act(() => root.unmount());
      root = createRoot(container);
      await act(async () => root.render(screen()));
      if (openButton) {
        await act(async () => getByRole(container, "button", { name: openButton }).click());
      }
      for (const path of paths) {
        expect(get.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
      }
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});

it("revalidates event settings once after a burst of content invalidations (#1503)", async () => {
  vi.useFakeTimers();
  const root = createRoot(document.createElement("div"));
  try {
    await act(async () =>
      root.render(
        <EventConfigProvider>
          <div />
        </EventConfigProvider>,
      ),
    );
    const onEvent = subscriptions.get(REALTIME_SCOPES.PUBLIC_CONTENT);
    expect(onEvent).toBeDefined();
    await act(async () => {
      onEvent?.();
      onEvent?.();
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(get.mock.calls.filter(([url]) => url === "/api/event")).toHaveLength(2);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
  }
});
