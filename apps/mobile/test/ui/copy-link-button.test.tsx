import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useCopyLinkTile } from "@/components/copy-link-button";
import { renderMobile } from "./render";

const CopyLinkButton = ({ projectId, submitted }: { projectId: number; submitted: boolean }) =>
  useCopyLinkTile(projectId, submitted);

const mockCopy = jest.fn();
jest.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {} }));
jest.mock("@/lib/clipboard", () => ({ clipboardModule: () => ({ setStringAsync: mockCopy }) }));
jest.mock("@/lib/env", () => ({
  API_URL: "https://api.example",
  EVENT_WEBSITE_URL: "https://event.example/",
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/components/project-ui", () => ({
  ActionTile: ({ label, onPress }: { label: string; onPress: () => void }) => {
    const React = jest.requireActual("react");
    const { Pressable } = jest.requireActual("react-native");
    return React.createElement(Pressable, {
      accessibilityRole: "button",
      accessibilityLabel: label,
      onPress,
    });
  },
}));
const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

it("copies the public project link", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
  mockCopy.mockResolvedValueOnce(true);
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<CopyLinkButton projectId={42} submitted />);
  await fireEvent.press(await screen.findByRole("button", { name: "copyLink" }));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("copyLinkSuccess"));
  expect(mockCopy).toHaveBeenCalledWith("https://event.example/gallery/42", {});
  expect(global.fetch).toHaveBeenCalledWith(
    "https://api.example/api/public/projects/42",
    expect.objectContaining({ credentials: "omit" }),
  );
});

it("hides copying for drafts and projects unavailable to anonymous visitors", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false });
  const view = await renderMobile(<CopyLinkButton projectId={42} submitted={false} />);
  expect(screen.queryByRole("button", { name: "copyLink" })).toBeNull();
  await view.unmount();
  await renderMobile(<CopyLinkButton projectId={42} submitted />);
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "copyLink" })).toBeNull();
});

it("reports a failed clipboard write", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
  mockCopy.mockResolvedValueOnce(false);
  const alert = jest.spyOn(Alert, "alert");
  await renderMobile(<CopyLinkButton projectId={42} submitted />);
  await fireEvent.press(await screen.findByRole("button", { name: "copyLink" }));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("copyLinkError"));
});

it("shows a failed visibility read and retries it (H59)", async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 500 })
    .mockResolvedValue({ ok: true });
  await renderMobile(<CopyLinkButton projectId={42} submitted />);
  await fireEvent.press(await screen.findByRole("button", { name: "retry" }));
  expect(await screen.findByRole("button", { name: "copyLink" })).toBeTruthy();
});
