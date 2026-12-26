import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ verified: true, closed: false }));

vi.mock("@/lib/session", () => ({ useMe: () => ({ emailVerified: state.verified }) }));
vi.mock("@/components/layout/edition-notice", () => ({
  useClosedEdition: () => (state.closed ? { name: "2025" } : null),
  EditionNotice: () => "edition",
}));
vi.mock("@/components/layout/verification-banner", () => ({ VerificationBanner: () => "email" }));
vi.mock("@/components/onboarding/onboarding-banner", () => ({ OnboardingBanner: () => "setup" }));

import { ShellNotice } from "./shell-notice";

beforeEach(() => Object.assign(state, { verified: true, closed: false }));

it.each([
  [{ verified: false, closed: true }, "email"],
  [{ verified: true, closed: true }, "edition"],
  [{ verified: true, closed: false }, "setup"],
])("shows one notice, the most urgent: %o", (next, shown) => {
  Object.assign(state, next);
  expect(renderToStaticMarkup(<ShellNotice />)).toBe(shown);
});
