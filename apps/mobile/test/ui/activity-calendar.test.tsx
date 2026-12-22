import { addActivityToCalendar } from "@/lib/activity-calendar";

const mockCreate = jest.fn();
jest.mock("expo", () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock("expo-calendar/legacy", () => ({
  createEventInCalendarAsync: (...args: unknown[]) => mockCreate(...args),
}));

it("adds an activity without Markdown markers in its notes (H45)", async () => {
  await addActivityToCalendar({
    title: "Dinner",
    description: "# Time to refuel\n\n- Have your **badge** ready",
    startsAt: "2027-02-26T20:00:00.000Z",
    endsAt: "2027-02-26T21:00:00.000Z",
  });
  expect(mockCreate).toHaveBeenCalledWith(
    expect.objectContaining({ notes: "Time to refuel\n\n- Have your badge ready" }),
  );
});
