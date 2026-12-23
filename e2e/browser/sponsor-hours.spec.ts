import { expect, test } from "./fixtures";
import { openSponsorTalks } from "./sponsor-talks-stub";

const text = {
  description: null,
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
};
const hour = (from: number) => ({
  startsAt: `2027-02-27T${from}:00:00.000Z`,
  endsAt: `2027-02-27T${from + 1}:00:00.000Z`,
  location: "Planta 1",
});

// H68
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`sponsor hours are not cut at ${size.width}px`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await openSponsorTalks(page, {
      "/api/schedule/sponsor-slots": {
        // Talks above the hours must not shrink them to what is left of the window.
        activities: Array.from({ length: 8 }, (_, i) => ({
          ...text,
          id: i + 1,
          scheduleId: null,
          title: `Draft ${i + 1}`,
          type: "talk",
          guestSpeakers: i % 2 ? ["Lynn Conway"] : [],
          speakers: [],
          enterprise: { id: 1, name: "Acme" },
        })),
        references: [{ ...text, ...hour(10), id: 1, title: "Breakfast", type: "meal" }],
        slots: [
          {
            ...hour(11),
            id: 2,
            claimedBy: { id: 1, name: "Acme" },
            content: { ...text, title: "Open talk", type: "talk", activityId: null },
          },
          {
            ...hour(11),
            id: 6,
            claimedBy: { id: 2, name: "Globex" },
            content: {
              ...text,
              title: "Shipping firmware on Fridays",
              type: "talk",
              activityId: 99,
            },
          },
          { ...hour(12), id: 3, claimedBy: null, content: null },
          { ...hour(13), id: 4, claimedBy: null, content: null },
          { ...hour(15), id: 5, claimedBy: null, content: null },
        ],
      },
    });
    const talks = page.getByRole("listitem").filter({ has: page.locator("dl") });
    await expect(talks).toHaveCount(10);
    // The rows a talk has, such as speakers, must not move its values.
    const valueEdges = await talks
      .locator("dd")
      .evaluateAll((values) =>
        values.map((value) => Math.round(value.getBoundingClientRect().left)),
      );
    expect(new Set(valueEdges).size).toBe(1);
    const track = page.locator("[data-calendar-track]");
    await expect(track.locator("[aria-label]")).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath("sponsor-hours.png") });
    // Text is squeezed inside its line box, so the block itself never overflows.
    expect(
      await track
        .locator("[aria-label] span")
        .evaluateAll((lines) =>
          lines
            .filter(
              (line) =>
                line.getBoundingClientRect().height + 1 < line.scrollHeight ||
                line.getBoundingClientRect().bottom >
                  (line.closest("[aria-label]") as HTMLElement).getBoundingClientRect().bottom,
            )
            .map((line) => line.textContent),
        ),
    ).toEqual([]);
    expect(
      await track.evaluate((node) => {
        const scroller = node.parentElement?.parentElement as HTMLElement;
        return scroller.scrollHeight - scroller.clientHeight;
      }),
    ).toBe(0);
  });
}
