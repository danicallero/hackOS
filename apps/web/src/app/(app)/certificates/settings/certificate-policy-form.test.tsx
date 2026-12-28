import { expect, it, vi } from "vitest";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { CertificatePolicyForm } from "./certificate-policy-form";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();

it("sends the changed certificate policy fields and retains them if the update fails", async () => {
  const settings = {
    minHours: 4,
    minReviewHours: 2,
    awardHours: null,
    issuerName: "Hackathon",
    issuerTaxId: null,
  };
  const onSaved = vi.fn();
  screen.net.reply("PUT /api/certificates/settings", () => apiFailure(422, "rejected"));

  await screen.open(
    <CertificatePolicyForm settings={settings} onSaved={onSaved} onDirtyChange={() => {}} />,
  );
  const label = text("certificateMinConfirmedHours");
  await screen.type(label, "6.5");
  await screen.click("button", text("saveChanges"));

  expect(screen.net.writes()).toEqual([["PUT /api/certificates/settings", { minHours: 6.5 }]]);
  await screen.shows(text("couldNotSaveEventSettings"));
  expect(await screen.find("spinbutton", new RegExp(label))).toHaveProperty("value", "6.5");
  expect(onSaved).not.toHaveBeenCalled();
});
