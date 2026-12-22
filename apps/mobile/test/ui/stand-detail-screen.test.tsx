import "./stands-mocks";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { StandDetailScreen } from "@/components/stand-detail-screen";
import { ApiError } from "@/lib/api";
import { currentError, resetErrorToast } from "@/lib/error-toast";
import type { StandSummary, StandTag } from "@/lib/stands";
import { renderMobile } from "./render";
import {
  fetchMock,
  mockDevice,
  mockReads,
  mockSetOptions,
  serveStands,
  stand,
} from "./stands-mocks";

const nfc: StandTag = {
  id: 4,
  kind: "nfc",
  code: "04AABBCCDDEEFF",
  label: "Lanyard Ana",
  createdAt: "",
};
const qr: StandTag = { id: 5, kind: "qr", code: "STAND-ABC", label: null, createdAt: "" };

function acme(overrides: Partial<StandSummary> = {}): StandSummary {
  return stand({ nfcCount: 1, latestQrTagId: 5, tags: [nfc, qr], ...overrides });
}

let stands: StandSummary[];
let mutation: (path: string, init?: { method?: string }) => Promise<unknown>;

async function confirmAlert() {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  await act(async () => buttons?.find((button) => button.style === "destructive")?.onPress?.());
}

beforeEach(() => {
  resetErrorToast();
  stands = [acme(), acme({ enterpriseId: 2, name: "Zeta", tags: [] })];
  mutation = () => Promise.resolve(undefined);
  serveStands(
    () => stands,
    (path, init) => mutation(path, init),
  );
});

describe("StandDetailScreen (#935)", () => {
  it("titles the screen with the company and lists its NFC tags and QR codes", async () => {
    await renderMobile(<StandDetailScreen />);
    expect(await screen.findByText("standsNfcTags")).toBeTruthy();
    expect(screen.getByText("standsQrCodes")).toBeTruthy();
    expect(screen.getByLabelText("Lanyard Ana, 04AABBCCDDEEFF")).toBeTruthy();
    expect(screen.getByLabelText("STAND-ABC")).toBeTruthy();
    expect(mockSetOptions).toHaveBeenLastCalledWith({ title: "Acme" });
    expect(screen.getByLabelText("standsScannableFor:Acme").props.value).toBe(true);
  });

  it("shows an empty state for a company without tags", async () => {
    stands = [acme({ tags: [], nfcCount: 0, qrCount: 0 })];
    await renderMobile(<StandDetailScreen />);
    expect(await screen.findByText("standsNoTags")).toBeTruthy();
    expect(screen.queryByText("standsNfcTags")).toBeNull();
  });

  it("turns scanning off and explains what that means", async () => {
    await renderMobile(<StandDetailScreen />);
    await fireEvent(await screen.findByLabelText("standsScannableFor:Acme"), "valueChange", false);
    expect(screen.getByLabelText("standsScannableFor:Acme").props.value).toBe(false);
    expect(screen.getByText("standsNotScannableNotice")).toBeTruthy();
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([path]) => path === "/api/enterprises/1/stand-scannable",
      );
      expect(call?.[1]).toMatchObject({
        method: "PUT",
        body: JSON.stringify({ scannable: false }),
      });
    });
  });

  it("rolls the switch back and alerts when the change fails", async () => {
    mutation = () => Promise.reject(new Error("boom"));
    await renderMobile(<StandDetailScreen />);
    await fireEvent(await screen.findByLabelText("standsScannableFor:Acme"), "valueChange", false);
    await waitFor(() => expect(currentError()?.message).toBe("standsScannableFailed"));
    expect(screen.getByLabelText("standsScannableFor:Acme").props.value).toBe(true);
  });

  it("removes an NFC tag only after the confirmation", async () => {
    await renderMobile(<StandDetailScreen />);
    const row = await screen.findByLabelText("Lanyard Ana, 04AABBCCDDEEFF");
    await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "remove" } });
    expect(Alert.alert).toHaveBeenCalledWith(
      "standsRemoveTagConfirm",
      undefined,
      expect.any(Array),
    );
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    await confirmAlert();
    await waitFor(() => expect(screen.queryByLabelText("Lanyard Ana, 04AABBCCDDEEFF")).toBeNull());
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(call?.[0]).toBe("/api/enterprises/1/stand-tags/4");
    expect(screen.queryByText("standsNfcTags")).toBeNull();
  });

  it("warns that printed copies stop working before removing a QR code", async () => {
    await renderMobile(<StandDetailScreen />);
    await fireEvent(await screen.findByLabelText("STAND-ABC"), "accessibilityAction", {
      nativeEvent: { actionName: "remove" },
    });
    expect(Alert.alert).toHaveBeenCalledWith(
      "standsRemoveTagConfirm",
      "standsRemoveQrDetail",
      expect.any(Array),
    );
  });

  it("keeps the tag and shows the localized fallback when removing fails", async () => {
    mutation = () => Promise.reject(new ApiError("Tag not found", 404, "not_found"));
    await renderMobile(<StandDetailScreen />);
    await fireEvent(await screen.findByLabelText("STAND-ABC"), "accessibilityAction", {
      nativeEvent: { actionName: "remove" },
    });
    await confirmAlert();
    await waitFor(() => expect(currentError()?.message).toBe("standsRemoveTagFailed"));
    expect(screen.getByLabelText("STAND-ABC")).toBeTruthy();
  });

  it("links a tag from the company and lists it at once", async () => {
    mutation = () =>
      Promise.resolve({ id: 9, kind: "nfc", code: "04A1B2C3D4E5F6", label: null, createdAt: "" });
    await renderMobile(<StandDetailScreen />);
    await fireEvent.press(await screen.findByLabelText("standsLinkNfc"));
    expect(await screen.findByText("standsLinked:Acme")).toBeTruthy();
    expect(mockReads[0]).toMatchObject({ claimBadge: true });
    expect(screen.getByLabelText("04A1B2C3D4E5F6")).toBeTruthy();
  });

  it("keeps Link tag disabled on a device without NFC", async () => {
    mockDevice.nfcStatus = "unsupported";
    await renderMobile(<StandDetailScreen />);
    expect(await screen.findByText("standsNfcUnavailable")).toBeTruthy();
    expect(screen.getByLabelText("standsLinkNfc").props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it("is staff only and does not load without sponsors:manage", async () => {
    mockDevice.capabilities = [CAPABILITIES.ACCREDIT_SCAN];
    await renderMobile(<StandDetailScreen />);
    expect(screen.getByText("requestUnavailable")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
