/** Who opens the list; no capabilities unless a test gives some. */
export const mockScheduleMe: { id: number; capabilities: string[] } = { id: 1, capabilities: [] };

/** H48: shared by the schedule list suites. Import it before the screen. */
jest.mock("@/components/saved-translation-review", () => ({
  useSavedTranslationReview: () => ({ offer: jest.fn(), review: null }),
}));
jest.mock("@/lib/use-unread-notifications", () => ({ useUnreadNotificationCount: () => 0 }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: jest.fn(),
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: mockScheduleMe }),
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    background: "#f5f5f7",
    label: "#171717",
    secondaryLabel: "#5f6368",
    separator: "#d1d1d6",
    surface: "#ffffff",
    tertiaryLabel: "#7c7c80",
  },
}));
