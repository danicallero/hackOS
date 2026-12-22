import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

// H11
for (const width of [1440, 393]) {
  test(`move a question out of a section and back without losing its data (${width})`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "chromium", "Pointer destination regression");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 1000 });
    let persistedTemplate: Record<string, unknown>[] | null = null;
    await page.route("**/api/**", async (route) => {
      if (new URL(route.request().url()).pathname === "/api/me/public-profile") {
        return route.fallback();
      }
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/applications/1" && route.request().method() === "PATCH") {
        persistedTemplate = route.request().postDataJSON().template;
      }
      const data =
        path === "/api/me"
          ? {
              ...shellUser,
              capabilities: [
                CAPABILITIES.APPLICATIONS_MANAGE,
                CAPABILITIES.APPLICATIONS_REVIEW,
                CAPABILITIES.APPLICATIONS_DECIDE,
              ],
            }
          : path === "/api/roles"
            ? []
            : path === "/api/applications/1"
              ? {
                  id: 1,
                  name: "Participant form",
                  template: persistedTemplate ?? [
                    {
                      key: "alpha",
                      label: { en: "Alpha field", es: "Alpha field", gl: "Alpha field" },
                      kind: "text",
                      required: false,
                      section_key: "about",
                    },
                  ],
                  sections: [
                    { key: "about", title: { en: "About you", es: "About you", gl: "About you" } },
                  ],
                  grants_role_ids: [],
                  description: null,
                  open_at: null,
                  close_at: null,
                  capacity: 100,
                  confirmation_window_hours: 48,
                  ask_shirt_size: false,
                  ask_food_intolerances: false,
                  current_form_version: 1,
                  has_confirmed_responses: false,
                }
              : path.startsWith("/api/applications/1/responses")
                ? responsesApiJson(new URL(route.request().url()), [])
                : {};
      await route.fulfill({ json: data });
    });

    // The cookie notice mounts after hydration and floats over the controls at 393 px.
    await page.addInitScript(() =>
      window.localStorage.setItem("hackos.cookie-notice.dismissed", "true"),
    );
    await page.goto("/applications/1?tab=builder");
    // The builder remounts its rows when data arrives.
    await expect(page.getByText("Alpha field", { exact: true })).toBeVisible();
    const handle = page.getByRole("button", { name: "Drag to reorder", exact: true });
    await expect(handle).toBeVisible();
    await handle.scrollIntoViewIfNeeded();
    const source = (await handle.boundingBox())!;
    const row = (await page.locator("[data-field-id]").boundingBox())!;
    const heightAtRest = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(source.x + 30, source.y + 30, { steps: 5 });
    const destination = page.getByText("Drop outside, after About you", { exact: true });
    await expect(destination).toBeVisible();
    // Zones appearing with the drag must not push the page away from the pointer.
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(heightAtRest);
    const preview = (await page.locator("[inert][aria-hidden=true]").boundingBox())!;
    // The list's divider is outside the row.
    expect(Math.abs(preview.height - row.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(preview.width - row.width)).toBeLessThanOrEqual(1);
    await destination.scrollIntoViewIfNeeded();
    const target = (await destination.boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 20 });
    await page.mouse.up();
    const section = page.getByRole("region", { name: "About you", exact: true });
    await expect(section.getByText("Alpha field", { exact: true })).toHaveCount(0);
    // dnd-kit swallows clicks for 50 ms after a drop.
    await expect(async () => {
      await page.getByRole("button", { name: "Save questions", exact: true }).click();
      expect(persistedTemplate?.[0]?.after_section_key).toBe("about");
    }).toPass();
    expect(persistedTemplate?.[0]?.section_key).toBeUndefined();
    await page.reload();
    await expect(section.getByText("Alpha field", { exact: true })).toHaveCount(0);
    await page.screenshot({
      path: `artifacts/surfaces/application-after-section-${width}.png`,
      fullPage: true,
    });
    await page.getByText("Alpha field", { exact: true }).click();
    await page.getByRole("combobox", { name: "Sections", exact: true }).click();
    await page.getByRole("option", { name: "About you", exact: true }).click();
    await expect(
      section.getByRole("textbox", { name: "Applicant question", exact: true }),
    ).toHaveValue("Alpha field");
  });
}

const title = (en: string) => ({ en, es: en, gl: en });

// H11, H12
for (const width of [1440, 390]) {
  test(`Logistics comes last until it is moved before another section (${width})`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "chromium", "Pointer destination regression");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 1000 });
    let sections: { key: string; title: unknown }[] = [
      { key: "about", title: title("About you") },
      { key: "legal", title: title("Legal") },
    ];
    const saved = () => sections.map((section) => section.key);
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/me/public-profile") return route.fallback();
      if (url.pathname === "/api/applications/1" && route.request().method() === "PATCH")
        sections = route.request().postDataJSON().sections;
      const bodies: Record<string, unknown> = {
        "/api/me": { ...shellUser, capabilities: [CAPABILITIES.APPLICATIONS_MANAGE] },
        "/api/roles": [],
        "/api/applications/1": {
          id: 1,
          name: "Participant form",
          template: [
            {
              key: "terms",
              label: title("Terms"),
              kind: "checkbox",
              required: true,
              section_key: "legal",
            },
          ],
          sections,
          grants_role_ids: [],
          description: null,
          open_at: null,
          close_at: null,
          capacity: 100,
          confirmation_window_hours: 48,
          ask_shirt_size: true,
          ask_food_intolerances: true,
          current_form_version: 1,
          has_confirmed_responses: false,
        },
        "/api/applications/1/responses": responsesApiJson(url, []),
      };
      await route.fulfill({ json: bodies[url.pathname] ?? {} });
    });
    await page.addInitScript(() =>
      window.localStorage.setItem("hackos.cookie-notice.dismissed", "true"),
    );
    await page.goto("/applications/1?tab=builder");

    const logistics = page.getByRole("region", { name: "Logistics", exact: true });
    const legal = page.getByRole("region", { name: "Legal", exact: true });
    const top = async (section: typeof logistics) => (await section.boundingBox())?.y ?? 0;
    const save = async () => {
      const done = page.waitForResponse(
        (response) =>
          response.request().method() === "PATCH" && response.url().endsWith("/applications/1"),
      );
      await page.getByRole("button", { name: "Save questions", exact: true }).click();
      await done;
      await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
    };
    const openMenu = () =>
      logistics.getByRole("button", { name: "More options: Logistics", exact: true }).click();

    await expect(logistics).toContainText("T-shirt size");
    await expect(logistics).toContainText("Dietary restrictions");
    await expect(logistics.getByRole("textbox")).toHaveCount(0);
    expect(await top(logistics)).toBeGreaterThan(await top(legal));

    await openMenu();
    await expect(page.getByRole("menuitem")).toHaveText(["Move up", "Move down"]);
    await page.getByRole("menuitem", { name: "Move up", exact: true }).click();
    await expect.poll(async () => (await top(logistics)) < (await top(legal))).toBe(true);
    await save();
    expect(saved()).toEqual(["about", "__logistics__", "legal"]);
    await page.reload();
    await expect(logistics).toBeVisible();
    expect(await top(logistics)).toBeLessThan(await top(legal));
    await page.screenshot({
      path: `artifacts/surfaces/application-logistics-${width}.png`,
      fullPage: true,
    });

    await openMenu();
    await page.getByRole("menuitem", { name: "Move down", exact: true }).click();
    await page.getByRole("button", { name: "Add section", exact: true }).click();
    const added = page.getByRole("region", { name: "section_3", exact: true });
    await expect(added).toBeVisible();
    expect(await top(logistics)).toBeGreaterThan(await top(added));
    await save();
    expect(saved()).toEqual(["about", "legal", "section_3"]);

    // The builder remounts its rows when the saved form arrives, which ends a drag.
    await expect(async () => {
      const handle = logistics.getByRole("button", {
        name: "Drag section to reorder",
        exact: true,
      });
      await handle.scrollIntoViewIfNeeded();
      const from = (await handle.boundingBox())!;
      const target = (await added.boundingBox())!;
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 20, from.y - 20, { steps: 5 });
      await page.mouse.move(target.x + 40, target.y + 30, { steps: 20 });
      await page.mouse.up();
      expect(await top(logistics)).toBeLessThan(await top(added));
    }).toPass();
    // dnd-kit swallows clicks for 50 ms after a drop.
    await expect(async () => {
      await page.getByRole("button", { name: "Save questions", exact: true }).click();
      expect(saved()).toEqual(["about", "legal", "__logistics__", "section_3"]);
    }).toPass();
  });
}
