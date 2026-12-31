import "./applications-mocks";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import ApplicationReviewScreen from "@/components/application-review-screen";
import ApplicationsScreen from "@/components/applications-screen";
import { PersonApplications } from "@/components/person-applications";
import { applicationNeighbours } from "@/lib/application-queue";
import {
  ANSWERS,
  answerAlert,
  DECIDER,
  DEGREES,
  fetchMock,
  mockAlert,
  mockPush,
  mockSession,
  mockShowError,
  REVIEWER,
  serve,
  TEMPLATE,
} from "./applications-mocks";
import { renderMobile } from "./render";

const detail = (status: string, overrides: object = {}) => ({
  response: {
    id: 40,
    user_id: 9,
    status,
    return_on_send: false,
    rejection_reason: null,
    responses: ANSWERS,
    submitted_at: "2027-01-10T10:00:00.000Z",
  },
  user: {
    name: "Ada Example",
    email: "ada@example.test",
    shirt_size: null,
    food_intolerances: [],
    food_intolerance_notes: null,
  },
  application: {
    name: "Participants",
    template: TEMPLATE,
    sections: [],
    ask_shirt_size: false,
    ask_food_intolerances: false,
    review_hidden_fields: [],
    ...overrides,
  },
  reviews: [
    { author_id: 2, score: 5, notes: "From someone else" },
    { author_id: 1, score: 3, notes: "Mine" },
  ],
  avg_score: 4.25,
});

async function open(status: string, capabilities: string[], overrides?: object) {
  mockSession.capabilities = capabilities;
  mockSession.params = { id: "40" };
  mockSession.glass = true;
  const sent = serve({
    "/api/responses/40": detail(status, overrides),
    "/api/public/degrees": DEGREES,
  });
  await renderMobile(<ApplicationReviewScreen />);
  await screen.findByText("Ada Example");
  return sent;
}

const pick = async (label: string) => {
  await fireEvent.press(await screen.findByRole("menuitem", { name: label }));
};

describe("the applications of a form (H13, H14, H57)", () => {
  const entry = {
    id: 40,
    user_id: 9,
    photo_url: null,
    name: "Ada Example",
    email: "ada@example.test",
    status: "review",
    return_on_send: false,
    submitted_at: null,
    avg_score: "4.5",
    reviews: [],
  };
  const reads = {
    "/api/applications": { applications: [{ id: 7, name: "Participants" }] },
    "/api/applications/7/responses/counts": {
      statuses: { review: 12, accepted_internal: 2, rejected_internal: 1, confirmed: 5 },
    },
    "/api/applications/7/responses": (path: string) =>
      path.includes("search=") || path.includes("my_review=")
        ? { responses: [], total: 0 }
        : { responses: [entry, { ...entry, id: 41, name: "Bea Example" }], total: 2 },
  };
  const lastList = () =>
    fetchMock.mock.calls
      .map(([path]) => String(path))
      .findLast((path) => path.includes("statuses="));

  it("opens on what waits for a review, and each view counts what it holds", async () => {
    mockSession.capabilities = DECIDER;
    serve(reads);
    await renderMobile(<ApplicationsScreen />);
    expect(await screen.findByText("Ada Example")).toBeTruthy();
    expect(screen.getByLabelText("dataStatusReview, 12")).toBeTruthy();
    expect(lastList()).toContain("statuses=review&");
    await fireEvent.press(screen.getByLabelText("workspaceOutbox, 3"));
    await waitFor(() => expect(lastList()).toContain("statuses=accepted_internal"));
  });

  it("opens an application and knows the one after it", async () => {
    mockSession.capabilities = DECIDER;
    serve(reads);
    await renderMobile(<ApplicationsScreen />);
    await fireEvent.press(await screen.findByText("Ada Example"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/others/applications/[id]",
      params: { id: "40" },
    });
    expect(applicationNeighbours(40)).toEqual({ previous: null, next: 41 });
    expect(applicationNeighbours(99)).toBeNull();
  });

  it("searches on the server", async () => {
    mockSession.capabilities = DECIDER;
    serve(reads);
    await renderMobile(<ApplicationsScreen />);
    await screen.findByText("Ada Example");
    await fireEvent.press(screen.getByLabelText("scheduleSearch"));
    await fireEvent.changeText(screen.getByLabelText("applicationsSearchPlaceholder"), "zoe");
    expect(await screen.findByText("scannerNoResults")).toBeTruthy();
    expect(lastList()).toContain("search=zoe");
  });

  it("asks for nothing without the permission", async () => {
    await renderMobile(<ApplicationsScreen />);
    expect(await screen.findByText("noAccessTitle")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("one application read by staff (H13, H14, H15)", () => {
  it("shows what was left blank and what was agreed to", async () => {
    await open("review", REVIEWER);
    expect(await screen.findByText("Computer Science")).toBeTruthy();
    expect(screen.getByText("GitHub")).toBeTruthy();
    expect(screen.getByText("columnUnanswered")).toBeTruthy();
    expect(screen.getByText("shareWithSponsorsStaffYes")).toBeTruthy();
  });

  it("gives a reviewer who does not decide nothing to press", async () => {
    await open("review", REVIEWER);
    expect(screen.queryByText("accept")).toBeNull();
  });

  it("keeps the fields the form hides from review until they are asked for", async () => {
    await open("review", REVIEWER, { review_hidden_fields: ["city"] });
    expect(screen.queryByText("City")).toBeNull();
    await fireEvent.press(screen.getByText("viewAllDetails"));
    expect(screen.getByText("City")).toBeTruthy();
  });

  it.each([
    ["accept", { decision: "accepted" }],
    ["reject", { decision: "rejected" }],
  ])("%s is internal, so it is not asked twice", async (label, body) => {
    const sent = await open("review", DECIDER);
    await fireEvent.press(screen.getByText(label));
    await waitFor(() => expect(sent).toEqual([{ path: "/api/responses/40/decide", body }]));
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("tells the applicant only after asking", async () => {
    const sent = await open("accepted_internal", DECIDER);
    await fireEvent.press(screen.getByText("sendDecision"));
    expect(sent).toEqual([]);
    await act(() => answerAlert("sendDecision"));
    await waitFor(() =>
      expect(sent).toEqual([{ path: "/api/responses/40/send-decision", body: undefined }]),
    );
  });

  it("revokes a place from the menu after asking", async () => {
    const sent = await open("confirmed", DECIDER);
    await pick("revokeSpot");
    expect(mockAlert).toHaveBeenCalledWith("revokeSpot", "revokeSpotWarning", expect.anything());
    await act(() => answerAlert("revokeSpot"));
    await waitFor(() => expect(sent[0]?.path).toBe("/api/responses/40/revoke-spot"));
  });

  it("answers for the applicant only with that permission", async () => {
    const sent = await open("accepted", [...DECIDER, "applications:confirm-override"]);
    await pick("declineOverride");
    await act(() => answerAlert("declineOverride"));
    await waitFor(() => expect(sent[0]?.path).toBe("/api/responses/40/decline"));
  });
});

describe("scoring an application (H13)", () => {
  const path = "/api/responses/40/my-review";

  it("starts from the person's own review and saves a new score with its notes", async () => {
    const sent = await open("review", REVIEWER);
    expect(screen.getByDisplayValue("Mine")).toBeTruthy();
    expect(screen.queryByDisplayValue("From someone else")).toBeNull();
    await fireEvent.press(screen.getByLabelText("5"));
    await waitFor(() =>
      expect(sent).toEqual([{ path, body: { score: 5, notes: "Mine", edit_session_id: "visit" } }]),
    );
  });

  it("takes the score back when it is pressed again", async () => {
    const sent = await open("review", REVIEWER);
    await fireEvent.press(screen.getByLabelText("3"));
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ score: null, notes: "Mine" }));
  });

  it("saves notes still being written when the page is left", async () => {
    const sent = await open("review", REVIEWER);
    await fireEvent.changeText(screen.getByLabelText("notesLabel"), "Strong ");
    expect(sent).toEqual([]);
    await screen.unmount();
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ score: 3, notes: "Strong" }));
  });

  it("keeps what was written when the save fails, and says so", async () => {
    await open("review", REVIEWER);
    const read = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(((url: string, init?: { method?: string }) =>
      init?.method ? Promise.reject(new Error("down")) : read?.(url)) as typeof fetchMock);
    await fireEvent.changeText(screen.getByLabelText("notesLabel"), "Strong");
    await waitFor(() => expect(mockShowError).toHaveBeenCalled(), { timeout: 3000 });
    expect(screen.getByDisplayValue("Strong")).toBeTruthy();
  });

  it("is not offered to who only decides", async () => {
    await open("review", ["applications:decide"]);
    expect(screen.queryByText("yourReview")).toBeNull();
  });
});

describe("applications on a person's page (H13, H57)", () => {
  const reads = {
    "/api/users/9/applications": {
      responses: [
        { id: 40, application_name: "Participants", status: "review", submitted_at: null },
      ],
    },
  };

  it.each([true, false])("opens the application (card: %s)", async (card) => {
    mockSession.capabilities = REVIEWER;
    serve(reads);
    await renderMobile(<PersonApplications userId={9} card={card} />);
    await fireEvent.press(await screen.findByText("Participants"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/others/applications/[id]",
      params: { id: "40" },
    });
  });

  it("asks for nothing for anyone else", async () => {
    await renderMobile(<PersonApplications userId={9} />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
