import { fireEvent, screen, within } from "@testing-library/react-native";
import { Platform } from "react-native";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { NfcReadCard } from "@/components/nfc-read-card";
import { renderMobile } from "./render";

const originalOs = Platform.OS;
afterEach(() => {
  Platform.OS = originalOs;
});

const card = (onCancel = jest.fn()) => (
  <NfcReadCard visible title="Read a badge" message="Hold it near" onCancel={onCancel} />
);

describe("NfcReadCard (H55)", () => {
  it("stands in for the system's sheet on Android and can be cancelled", async () => {
    Platform.OS = "android";
    const onCancel = jest.fn();
    await renderMobile(card(onCancel));
    expect(screen.getByRole("header")).toHaveTextContent("Read a badge");
    await fireEvent.press(screen.getByRole("button"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("keeps the ink of its own card over a page with a wash", async () => {
    Platform.OS = "android";
    await renderMobile(<InkContext.Provider value={BACKDROP_INK}>{card()}</InkContext.Provider>);
    expect(within(screen.getByRole("button")).getByText(/./)).toHaveStyle({
      color: PAGE_INK.label,
    });
  });

  it("stays out of the way of the system's sheet on iOS", async () => {
    Platform.OS = "ios";
    await renderMobile(card());
    expect(screen.queryByText("Read a badge")).toBeNull();
  });
});
