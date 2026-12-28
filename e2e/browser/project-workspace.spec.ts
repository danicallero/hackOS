import { mkdir } from "node:fs/promises";
import type { Page, Route } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const label = (en: string) => ({ en, es: en, gl: en });
const fields = [
  {
    key: "name",
    kind: "textarea",
    label: label("What did you build?"),
    required: true,
    project_description: true,
  },
];
const member = { id: 22, name: "Alex", surname: "Rivera", email: "alex@example.test" };
const challenge = {
  id: 1,
  challengeId: 1,
  title: "Best hack",
  mandatory: false,
  status: "waiting",
  position: 3,
};
const base = {
  id: 10,
  name: "Neural Beans",
  description: "Coffee roasting with machine learning.",
  submissionStatus: "submitted",
  canEdit: true,
  canSubmit: false,
  presentationTimingPreference: "early",
  responses: { name: "Coffee roasting with machine learning." },
  revision: 0,
  template: fields,
  sections: [],
  members: [{ userId: 22, name: "Alex Rivera", status: "active", photoUrl: null }],
  challenges: [challenge],
};

async function openMyProject(
  page: Page,
  project: () => Record<string, unknown>,
  respond: (path: string, route: Route) => Promise<void> | undefined,
) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: [], hasProject: true } });
    if (path === "/api/me/projects/10")
      return route.fulfill({ json: { ...base, isMember: true, ...project() } });
    return respond(path, route) ?? route.fulfill({ json: { items: [], unreadCount: 0 } });
  });
  await page.goto("/my-project/10");
}

for (const editable of [true, false]) {
  test(`staff inspect in reading mode and edit explicitly (edit permission: ${editable})`, async ({
    page,
  }, info) => {
    let responses = { ...base.responses };
    let revision = 0;
    let created: Record<string, unknown> | null = null;
    await page.addInitScript(() => {
      localStorage.setItem("hackos-language", "en");
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    });
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/me")
        return route.fulfill({
          json: {
            ...shellUser,
            capabilities: [
              CAPABILITIES.PROJECTS_READ,
              ...(editable ? [CAPABILITIES.PROJECTS_EDIT, CAPABILITIES.EXPORTS_RUN] : []),
            ],
          },
        });
      if (path === "/api/projects/estimates") return route.fulfill({ json: [challenge] });
      if (path === "/api/projects/form")
        return route.fulfill({ json: { version: 1, template: fields, sections: [] } });
      if (path === "/api/projects/member-candidates")
        return route.fulfill({ json: { users: [member] } });
      if (path === "/api/repos/10/draft") {
        responses = route.request().postDataJSON().responses;
        return route.fulfill({ json: { responses, revision: ++revision } });
      }
      if (path === "/api/repos/10" || path === "/api/repos/11")
        return route.fulfill({
          json: {
            ...base,
            responses,
            revision,
            id: path.endsWith("11") ? 11 : 10,
            canEdit: editable,
          },
        });
      if (path === "/api/repos") {
        if (route.request().method() === "POST") {
          created = route.request().postDataJSON();
          return route.fulfill({ json: { id: 11 } });
        }
        return route.fulfill({ json: { repos: [base] } });
      }
      return route.fulfill({ json: { items: [], unreadCount: 0 } });
    });
    await page.goto("/projects/10");
    await expect(page.getByRole("heading", { name: "Neural Beans", exact: true })).toBeVisible();
    await expect(
      page.getByText("Coffee roasting with machine learning.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("textbox", { name: "What did you build?" })).toHaveCount(0);
    await expect(page.getByText("Alex Rivera", { exact: true })).toBeVisible();
    await mkdir("artifacts/project-workspace", { recursive: true });
    await page.screenshot({
      path: `artifacts/project-workspace/inspect-${editable}-${info.project.name}.png`,
      fullPage: true,
      animations: "disabled",
    });
    if ((page.viewportSize()?.width ?? 1024) < 768) {
      const trigger = await page.locator("button[data-sidebar='trigger']").boundingBox();
      const arrow = await page.locator("[data-back-link] svg").boundingBox();
      expect(arrow && trigger && arrow.x - (trigger.x + trigger.width)).toBeGreaterThanOrEqual(8);
    }
    if (!editable) {
      await expect(page.getByRole("button", { name: "Edit project", exact: true })).toHaveCount(0);
      return;
    }
    // #1484
    const remove = await page
      .getByRole("button", { name: "Delete project", exact: true })
      .boundingBox();
    expect(Math.round(remove?.x ?? -2)).toBe(
      Math.round((await page.locator("#main-content header").first().boundingBox())?.x ?? -1),
    );
    await page.getByRole("button", { name: "Edit project", exact: true }).click();
    const name = page.getByRole("textbox", { name: "What did you build?" });
    await name.fill("Updated project description.");
    await expect.poll(() => responses.name).toBe("Updated project description.");
    await page.screenshot({
      path: `artifacts/project-workspace/edit-${info.project.name}.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "View project", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "What did you build?" })).toHaveCount(0);
    await expect(page.getByText("Updated project description.", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to Manage projects", exact: true }).click();
    await page.getByRole("link", { name: "Neural Beans" }).locator("visible=true").first().click();
    await expect(page.getByText("Updated project description.", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to Manage projects", exact: true }).click();
    await page.getByRole("button", { name: "Create project", exact: true }).click();
    const panel = page.getByRole("dialog");
    await panel
      .getByRole("textbox", { name: "Name (Required)", exact: true })
      .fill("Created for Alex");
    await panel.getByRole("combobox", { name: "Team" }).click();
    await page.keyboard.press("Escape");
    // A missing required value is reported on submit, not on leaving the field.
    const teamRequired = panel.getByText("Choose at least one team member.", { exact: true });
    await expect(teamRequired).toHaveCount(0);
    await expect(panel.getByRole("textbox", { name: "What did you build?" })).toBeVisible();
    await panel.getByRole("button", { name: "Create project", exact: true }).click();
    await expect(teamRequired).toBeVisible();
    await panel.getByRole("combobox", { name: "Team" }).click();
    await panel.getByPlaceholder(/Search.*name.*email/i).fill("Alex");
    await panel.getByRole("option", { name: /Alex.*Rivera/ }).click();
    await expect(panel.getByRole("link", { name: "Neural Beans", exact: true })).toBeVisible();
    await panel
      .getByRole("textbox", { name: "What did you build?" })
      .fill("Created on behalf of the selected team.");
    await page.evaluate(() => document.fonts.ready);
    await expect(panel.getByRole("textbox", { name: "Name (Required)", exact: true })).toHaveValue(
      "Created for Alex",
    );
    await page.screenshot({
      path: `artifacts/project-workspace/create-${info.project.name}.png`,
      fullPage: true,
      animations: "disabled",
    });
    await panel.getByRole("button", { name: "Create project", exact: true }).click();
    await expect
      .poll(() => created)
      .toMatchObject({
        name: "Created for Alex",
        memberUserIds: [22],
        responses: { name: "Created on behalf of the selected team." },
      });
    await expect(page).toHaveURL(/\/projects\/11$/);
    await expect(page.getByRole("textbox", { name: "What did you build?" })).toHaveCount(0);
  });
}

test("submitted participants are frozen until they withdraw, then edit and submit again (H20, H21)", async ({
  page,
}, info) => {
  let responses = { ...base.responses };
  let revision = 0;
  let status = "submitted";
  let submissions = 0;
  await openMyProject(
    page,
    () => ({
      submissionStatus: status,
      canEdit: status === "draft",
      canSubmit: status === "draft",
      canWithdraw: status === "submitted",
      responses,
      revision,
    }),
    (path, route) => {
      if (path.endsWith("/draft")) {
        responses = route.request().postDataJSON().responses;
        return route.fulfill({ json: { responses, revision: ++revision } });
      }
      if (path.endsWith("/withdraw-submission")) {
        status = "draft";
        return route.fulfill({ json: { submissionStatus: "draft" } });
      }
      if (path.endsWith("/submit")) {
        submissions++;
        status = "submitted";
        return route.fulfill({ json: { submissionStatus: "submitted" } });
      }
    },
  );
  await expect(page.getByRole("textbox", { name: "What did you build?" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit project", exact: true })).toHaveCount(0);
  await mkdir("artifacts/project-workspace", { recursive: true });
  await page.screenshot({
    path: `artifacts/project-workspace/submitted-${info.project.name}.png`,
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Withdraw submission to edit", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "What did you build?" })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => submissions).toBe(1);
  await expect(
    page.getByRole("button", { name: "Withdraw submission to edit", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Withdraw submission to edit", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "What did you build?" })).toBeVisible();
  await page
    .getByRole("textbox", { name: "What did you build?" })
    .fill("Changes after withdrawing.");
  await expect.poll(() => responses.name).toBe("Changes after withdrawing.");
  await page.getByRole("button", { name: "Submit project", exact: true }).click();
  await expect.poll(() => submissions).toBe(2);
  const celebration = page.getByRole("status").filter({ hasText: "Project shipped" });
  await expect(celebration).toBeVisible();
  await expect(celebration).toHaveCSS("opacity", "1");
  await page.screenshot({
    path: `artifacts/project-workspace/just-submitted-${info.project.name}.png`,
  });
  await expect(celebration).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Withdraw submission to edit", exact: true }),
  ).toBeVisible();
});

test("a complete draft offers Submit project beside Edit project in reading mode (H20)", async ({
  page,
}, info) => {
  let submissions = 0;
  await openMyProject(
    page,
    () => ({
      submissionStatus: submissions ? "submitted" : "draft",
      canEdit: !submissions,
      canSubmit: !submissions,
    }),
    (path, route) => {
      if (path.endsWith("/draft"))
        return route.fulfill({ json: { responses: base.responses, revision: 1 } });
      if (path.endsWith("/submit")) {
        submissions++;
        return route.fulfill({ json: { submissionStatus: "submitted" } });
      }
    },
  );
  const submit = page.getByRole("button", { name: "Submit project", exact: true });
  const edit = page.getByRole("button", { name: "Edit project", exact: true });
  await expect(submit).toBeVisible();
  await expect(edit).toBeVisible();
  const [submitBox, editBox] = [await submit.boundingBox(), await edit.boundingBox()];
  // docs/design/ui-standard.md §3
  expect(submitBox?.x).toBeGreaterThan(editBox?.x ?? Number.POSITIVE_INFINITY);
  await mkdir("artifacts/project-workspace", { recursive: true });
  await page.screenshot({
    path: `artifacts/project-workspace/draft-actions-${info.project.name}.png`,
    fullPage: true,
    animations: "disabled",
  });
  await submit.click();
  await expect.poll(() => submissions).toBe(1);
  await expect(submit).toHaveCount(0);
});

test("a review reader chooses the challenge from the project record", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: {
          ...shellUser,
          capabilities: [CAPABILITIES.PROJECTS_READ, CAPABILITIES.QUEUE_ADMIN],
        },
      });
    if (path === "/api/repos/10") return route.fulfill({ json: { ...base, canEdit: false } });
    if (path === "/api/projects/form")
      return route.fulfill({ json: { version: 1, template: fields, sections: [] } });
    if (path === "/api/queue/reviews")
      return route.fulfill({
        json: {
          reviews: [
            { entryId: 7, repoId: 10, challengeTitle: "Best hack" },
            { entryId: 8, repoId: 10, challengeTitle: "Sustainability" },
            { entryId: 9, repoId: 11, challengeTitle: "Another project" },
          ],
          total: 3,
        },
      });
    return route.fulfill({ json: { items: [], unreadCount: 0 } });
  });
  await page.goto("/projects/10");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Best hack" })).toHaveAttribute(
    "href",
    "/queue/reviews/7",
  );
  await expect(page.getByRole("menuitem", { name: "Sustainability" })).toHaveAttribute(
    "href",
    "/queue/reviews/8",
  );
  await expect(page.getByRole("menuitem", { name: "Another project" })).toHaveCount(0);
  await page.screenshot({ path: ".screenshots/project-reviews.png" });
});

for (const [status, label, part] of [
  ["draft", "Draft", ".blocks-roof"],
  ["submitted", "Shipped", ".ship"],
] as const)
  test(`the ${status} drawing plays once, then only under the mouse (H20)`, async ({ page }) => {
    await openMyProject(
      page,
      () => ({ submissionStatus: status, canEdit: false }),
      () => undefined,
    );
    const state = page.locator("[data-slot=project-status]");
    const running = () =>
      state.evaluate(
        (node, selector) =>
          node
            .querySelector(selector)
            ?.getAnimations()
            .filter((a) => a.playState === "running").length,
        part,
      );
    await expect(state).toContainText(label);
    await page.mouse.move(0, 0);
    await expect.poll(running, { timeout: 8000 }).toBe(0);
    await state.hover();
    await expect.poll(running).toBeGreaterThan(0);
    await page.waitForTimeout(4500);
    expect(await running()).toBeGreaterThan(0);
    await page.mouse.move(0, 0);
    await expect.poll(running).toBe(0);
  });

test("the team reads its place, wait and room, and a call leads the page (H29, H38)", async ({
  page,
}) => {
  const room = { id: 1, name: "Lab 2.1", location: "First floor" };
  const entry = { repoId: 10, repoName: "Neural Beans", rooms: [room] };
  let turns = [
    {
      ...entry,
      entryId: 1,
      challengeTitle: "Best hack",
      status: "waiting",
      position: 3,
      etaMinutes: 25,
      room: null as typeof room | null,
    },
  ];
  await openMyProject(
    page,
    () => ({ submissionStatus: "submitted", canEdit: false, isMember: true }),
    () => undefined,
  );
  await page.route("**/api/queue/me", (route) => route.fulfill({ json: turns }));
  await page.reload();
  const queue = page.getByRole("region", { name: "My queue" });
  await expect(queue).toContainText("3 Position");
  await expect(queue).toContainText(/Wait ~25 min, around \d\d:\d[05]/);
  await expect(queue).toContainText("You present in Lab 2.1");
  const lead = page.locator("[data-slot=queue-lead]");
  await expect(lead).toContainText("No need to wait by the door.");
  await expect(lead).not.toHaveRole("alert");
  await expect(page.locator("[data-slot=project-status]")).toHaveCount(0);

  turns = [{ ...turns[0], status: "called", position: 0, etaMinutes: 0, room }];
  await page.reload();
  const call = page.getByRole("alert").filter({ hasText: "Go to the door" });
  await expect(call).toContainText("Lab 2.1");
  await expect(call).toContainText("Wait outside. Do not enter yet.");
  await expect(queue).toHaveCount(0);

  turns = [{ ...turns[0], status: "completed", position: 0, room: null }];
  await page.reload();
  await expect(lead).toContainText("Presented");
  await expect(queue).toContainText("Best hack");
});
