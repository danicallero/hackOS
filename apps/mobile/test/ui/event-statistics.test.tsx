import { screen } from "@testing-library/react-native";
import { EventStatistics } from "@/components/event-statistics";
import type { EventStats } from "@/lib/event-stats";
import { setEventTimeZone } from "@/lib/event-time";
import { renderMobile } from "./render";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

const stats: EventStats = {
  accreditedCount: 180,
  currentlyPresent: 120,
  attendanceByRole: [
    { role: "Participant", eligible: 200, accredited: 160, inside: 110 },
    { role: "Mentor", eligible: 25, accredited: 20, inside: 10 },
  ],
  projects: {
    total: 42,
    challenges: [
      { challengeId: 1, title: "Best hardware", titleI18n: { es: "Mejor hardware" }, projects: 12 },
      { challengeId: 2, title: "Open data", titleI18n: null, projects: 0 },
    ],
  },
  hourly: {
    accreditations: [
      { bucket: "2026-02-20T08:00:00.000Z", n: 30 },
      { bucket: "2026-02-20T09:00:00.000Z", n: 95 },
      { bucket: "2026-02-20T11:00:00.000Z", n: 55 },
    ],
    meals: [],
    activities: [],
  },
  meals: [
    {
      activityId: 1,
      name: "Friday dinner",
      served: 150,
      distinctPeople: 140,
      repeats: 10,
      presentAttendees: 90,
    },
  ],
  activities: [
    {
      activityId: 2,
      name: "Opening talk",
      category: "talk",
      scans: 0,
      attendees: 0,
      repeats: 0,
      presentAttendees: 0,
    },
  ],
};

describe("event statistics", () => {
  beforeAll(() => setEventTimeZone("UTC"));

  it("leads with the headline numbers and summarises each chart", async () => {
    await renderMobile(<EventStatistics stats={stats} />);

    expect(screen.getByText("Inside now")).toBeTruthy();
    expect(screen.getByText("120")).toBeTruthy();
    expect(screen.getByText("180")).toBeTruthy();
    expect(screen.getByText("of 225")).toBeTruthy();
    expect(screen.getByText("42")).toBeTruthy();

    expect(screen.getByText("Arrivals by hour")).toBeTruthy();
    expect(
      screen.getByLabelText(/^180 arrivals between .+ and .+\. Busiest hour .+, with 95\.$/),
    ).toBeTruthy();

    expect(screen.getByText("By role")).toBeTruthy();
    expect(screen.getByLabelText("Participant: 110 inside, 160 of 200 accredited")).toBeTruthy();

    expect(screen.getByText("Friday dinner")).toBeTruthy();
    expect(screen.getByText("75% of those inside")).toBeTruthy();
    // An activity nobody has attended yet is not a leader.
    expect(screen.queryByText("Activities")).toBeNull();
  });

  it("counts the projects in each challenge", async () => {
    await renderMobile(<EventStatistics stats={stats} />);
    expect(screen.getByText("Projects by challenge")).toBeTruthy();
    expect(screen.getByLabelText("Best hardware: 12 projects")).toBeTruthy();
    expect(screen.getByLabelText("Open data: 0 projects")).toBeTruthy();
  });
});
