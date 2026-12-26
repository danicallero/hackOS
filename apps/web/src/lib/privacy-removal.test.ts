import { describe, expect, it } from "vitest";
import { setupBrowserStorage } from "@/test/memory-storage";
import {
  type AccountRemovalEligibility,
  accountRemovalIdempotencyKey,
  accountRemovalRequest,
  clearAccountRemovalProgress,
  clearWebAccountData,
  readAccountRemovalProgress,
  saveAccountRemovalProgress,
} from "./privacy-removal";

setupBrowserStorage();

describe("account removal eligibility", () => {
  it.each([
    ["delete", "DELETE", "/api/users/42"],
    ["anonymize", "POST", "/api/users/42/anonymize"],
  ] as const)("selects %s before confirmation", (action, method, path) => {
    const eligibility: AccountRemovalEligibility = {
      action,
      reasonCode: action === "delete" ? "fresh_account" : "operational_history",
      accessRevoked: true,
      operationalHistoryRetained: action === "anonymize",
      activeEventConsequences: action === "anonymize",
      requiresVenueExit: false,
      integrityWarning: false,
      securityPinRequired: false,
      reauthenticationRequired: false,
    };
    expect(accountRemovalRequest(42, eligibility.action)).toEqual({ method, path });
  });

  it("creates a unique idempotency key per destructive attempt", () => {
    const first = accountRemovalIdempotencyKey("delete");
    const second = accountRemovalIdempotencyKey("delete");
    expect(first).toMatch(/^account-delete-/);
    expect(second).not.toBe(first);
  });

  it("clears app-owned browser state after account closure", () => {
    window.localStorage.setItem("hackos:profile", "identity");
    window.localStorage.setItem("queue-ops-arrival-hints", "1");
    window.localStorage.setItem("hackos:logistics:meal-scans:v2:other-owner", "encrypted");
    window.localStorage.setItem("hackos:logistics:meal-scans", "legacy");
    window.localStorage.setItem("unrelated-app", "keep");
    window.sessionStorage.setItem("profile-cache", "identity");

    clearWebAccountData();

    expect(window.localStorage.getItem("hackos:profile")).toBeNull();
    expect(window.localStorage.getItem("queue-ops-arrival-hints")).toBeNull();
    expect(window.localStorage.getItem("hackos:logistics:meal-scans:v2:other-owner")).toBeNull();
    expect(window.localStorage.getItem("hackos:logistics:meal-scans")).toBeNull();
    expect(window.localStorage.getItem("unrelated-app")).toBe("keep");
    expect(window.sessionStorage.length).toBe(0);
  });

  it.each([
    "pending_exit",
    "processing",
    "device_cleanup_pending",
  ] as const)("stores restart-safe %s progress without an identity", (status) => {
    saveAccountRemovalProgress({ action: "anonymize", status });

    expect(readAccountRemovalProgress()).toEqual({ action: "anonymize", status });
    expect(window.localStorage.getItem("hackos:account-removal-progress")).not.toContain("email");

    clearAccountRemovalProgress();
    expect(readAccountRemovalProgress()).toBeNull();
  });
});
