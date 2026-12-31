import "./applications-mocks";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import MyApplicationScreen from "@/components/my-application-screen";
import MyApplicationsScreen from "@/components/my-applications-screen";
import { ApiError } from "@/lib/api";
import {
  ANSWERS,
  answerAlert,
  DEGREES,
  fetchMock,
  mockAlert,
  mockPush,
  mockRefetch,
  mockSession,
  mockShowError,
  serve,
  TEMPLATE,
} from "./applications-mocks";
import { renderMobile } from "./render";

const mine = (overrides: object = {}) => ({
  id: 40,
  application_name: "Participants",
  status: "accepted",
  responses: ANSWERS,
  submitted_at: "2027-01-10T10:00:00.000Z",
  close_at: "2027-01-20T10:00:00.000Z",
  confirmation_expires_at: "2099-01-20T10:00:00.000Z",
  rejection_reason: null,
  allow_resubmit_after_close: false,
  template: TEMPLATE,
  sections: [],
  shirt_size: "M",
  food_intolerances: [],
  food_intolerance_notes: null,
  ...overrides,
});

async function open(overrides: object = {}) {
  mockSession.params = { id: "7" };
  const sent = serve({
    "/api/applications/7/response": mine(overrides),
    "/api/public/degrees": DEGREES,
  });
  await renderMobile(<MyApplicationScreen />);
  await screen.findByText("Participants");
  return sent;
}

describe("My applications (H12)", () => {
  it("lists each application with its state and opens it", async () => {
    serve({
      "/api/me/applications": {
        responses: [
          {
            id: 40,
            application_id: 7,
            application_name: "Participants",
            status: "review",
            submitted_at: "2027-01-10T10:00:00.000Z",
            closed: false,
          },
        ],
      },
    });
    await renderMobile(<MyApplicationsScreen />);
    expect(await screen.findByText("dataStatusReview")).toBeTruthy();
    await fireEvent.press(screen.getByText("Participants"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/others/my-applications/[id]",
      params: { id: "7" },
    });
  });

  it("says that there is none, and that a failed load is not that", async () => {
    serve({ "/api/me/applications": { responses: [] } });
    const { unmount } = await renderMobile(<MyApplicationsScreen />);
    expect(await screen.findByText("notAppliedYetTitle")).toBeTruthy();
    await unmount();
    serve({ "/api/me/applications": new ApiError("down", 503) });
    await renderMobile(<MyApplicationsScreen />);
    expect(await screen.findByText("couldNotLoadYourApplications")).toBeTruthy();
    expect(screen.queryByText("notAppliedYetTitle")).toBeNull();
  });
});

describe("one of my applications (H12, H15)", () => {
  it("reads the answers as they were given", async () => {
    await open();
    expect(await screen.findByText("Computer Science")).toBeTruthy();
    expect(screen.getByText("To learn")).toBeTruthy();
    expect(screen.getByText("Lugo, Lugo, Spain")).toBeTruthy();
    expect(screen.getByText("yesLabel")).toBeTruthy();
    expect(screen.getByText("cv.pdf")).toBeTruthy();
    expect(screen.queryByText("GitHub")).toBeNull();
  });

  it("confirms the place and asks for the new access", async () => {
    const sent = await open();
    await fireEvent.press(screen.getByText("confirmPlace"));
    await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
    expect(sent).toEqual([{ path: "/api/me/responses/40/confirm", body: undefined }]);
  });

  it("gives up the place only after asking", async () => {
    const sent = await open();
    await fireEvent.press(screen.getByText("declinePlace"));
    expect(mockAlert).toHaveBeenCalledWith(
      "declinePlaceQuestion",
      "releaseEmailPlaceDesc",
      expect.anything(),
    );
    expect(sent).toEqual([]);
    await act(() => answerAlert("declinePlace"));
    await waitFor(() => expect(sent[0]?.path).toBe("/api/me/responses/40/decline"));
  });

  it("leaves the waitlist", async () => {
    const sent = await open({ status: "waitlist" });
    await fireEvent.press(screen.getByText("withdrawFromWaitlist"));
    await act(() => answerAlert("leaveWaitlist"));
    await waitFor(() => expect(sent[0]?.path).toBe("/api/applications/7/response/withdraw"));
  });

  it("offers no confirmation once its time is over", async () => {
    await open({ confirmation_expires_at: "2020-01-01T00:00:00.000Z" });
    expect(screen.getByText("confirmationExpiredTitle")).toBeTruthy();
    expect(screen.queryByText("confirmPlace")).toBeNull();
  });

  it("reports a confirmation the server refuses and reads the state again", async () => {
    await open();
    const read = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(((path: string, init?: { method?: string }) =>
      init?.method === "POST"
        ? Promise.reject(new ApiError("expired", 409))
        : path.startsWith("/api/applications")
          ? Promise.resolve(mine({ status: "expired" }))
          : read?.(path)) as typeof fetchMock);
    await fireEvent.press(screen.getByText("confirmPlace"));
    expect(await screen.findByText("confirmationExpiredTitle")).toBeTruthy();
    expect(mockShowError).toHaveBeenCalled();
  });

  it("shows why it was returned and sends the applicant to the form", async () => {
    await open({
      status: "draft",
      rejection_reason: "Add your university",
      allow_resubmit_after_close: true,
    });
    expect(screen.getByText("returnedForChanges")).toBeTruthy();
    expect(screen.getByText("Add your university")).toBeTruthy();
    expect(screen.getByText("applicationsContinueWeb")).toBeTruthy();
  });

  it("does not offer a draft whose form closed", async () => {
    await open({ status: "draft", close_at: "2020-01-01T00:00:00.000Z" });
    expect(screen.getByText("applicationClosed")).toBeTruthy();
    expect(screen.queryByText("applicationsContinueWeb")).toBeNull();
  });
});
