import { test, expect, type Page, type Route } from "./test";

// Teacher assignments (FE-14) with synthetic data: the API answers are mocked, so every state of
// the Figma section (Default, Assign dialog, Conflict, Success, Empty) and the errors can be shown
// without real teachers and children.

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/admin/users?**", (route) =>
    route.fulfill({
      json: { accounts: 0, needAttention: 0, total: 0, page: 1, pages: 0, users: [] },
    }),
  );
  await page.route("**/api/v1/admin/shell", (route) =>
    route.fulfill({ json: { status: "success", unread: 0, openReports: 0 } }),
  );
});

const ADMIN = { token: "e2e-admin-token", user: { id: "e2e-admin-0001", role: "platform_admin" } };

const OMAR = "7e0000000000000000000001";
const SARA = "7e0000000000000000000002";
const ADAM = "c00000000000000000000001";
const LINA = "c00000000000000000000002";
const NAMES: Record<string, string> = {
  [OMAR]: "Omar Haddad",
  [SARA]: "Sara Mahmoud",
  [ADAM]: "Adam R.",
  [LINA]: "Lina K.",
};

type Item = { id: string; teacherId: string; childId: string };

function view({ id, teacherId, childId }: Item, withNames = true) {
  return {
    id,
    teacherId,
    childId,
    familyId: "f00000000000000000000001",
    assignedBy: ADMIN.user.id,
    status: "active",
    startedAt: "2026-12-01T09:00:00.000Z",
    endedAt: null,
    // The list names the people; the answer to POST does not.
    ...(withNames ? { teacherName: NAMES[teacherId], childName: NAMES[childId] } : {}),
  };
}

type Api = {
  list?: () => { status: number; body?: unknown } | undefined;
  create?: (body: { teacherId: string; childId: string }) => { status: number; body: unknown };
};

/**
 * A small teacher-assignments API in memory: the list, POST and PATCH /:id/end. It keeps what
 * the page sent, so a test can check it.
 */
async function mockAssignments(page: Page, items: Item[], api: Api = {}) {
  const sent: { method: string; path: string; body?: unknown }[] = [];
  let next = 10;
  await page.route("**/api/v1/admin/teacher-assignments**", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postDataJSON() as { teacherId: string; childId: string } | null;
    sent.push({ method: request.method(), path: url.pathname, body });

    if (request.method() === "GET") {
      const answer = api.list?.();
      if (answer) return route.fulfill({ status: answer.status, json: answer.body ?? {} });
      return route.fulfill({ json: { status: "success", assignments: items.map((i) => view(i)) } });
    }
    if (request.method() === "POST" && body) {
      const answer = api.create?.(body);
      if (answer) return route.fulfill({ status: answer.status, json: answer.body });
      const made = { id: `a5000000000000000000${String(next++).padStart(4, "0")}`, ...body };
      items.unshift(made);
      return route.fulfill({
        status: 201,
        json: { status: "success", assignment: view(made, false) },
      });
    }
    const id = /teacher-assignments\/([^/]+)\/end$/.exec(url.pathname)?.[1];
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) return route.fulfill({ status: 404, json: { message: "Assignment not found" } });
    const [ended] = items.splice(index, 1);
    return route.fulfill({
      json: {
        status: "success",
        assignment: { ...view(ended!), status: "ended" },
        bookingsCancelled: 0,
      },
    });
  });
  return sent;
}

function twoAssignments(): Item[] {
  return [
    { id: "a50000000000000000000001", teacherId: OMAR, childId: ADAM },
    { id: "a50000000000000000000002", teacherId: SARA, childId: LINA },
  ];
}

/** Signs the synthetic admin in, then opens the legacy bookmarked URL. */
async function openAssignments(page: Page) {
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({ status: 200, json: { status: "success", ...ADMIN } }),
  );
  await page.route("**/api/v1/health", (route) => route.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/dashboard?**", (route) =>
    route.fulfill({ status: 503, json: { status: "error" } }),
  );
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-admin");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Users", exact: true }).first().click();
  await expect(page).toHaveURL(/\/admin\/users\/customers$/);
  await expect(page.getByRole("link", { name: "Teacher Assignments" })).toHaveCount(0);
  await page.goto("/en/admin/users/assignments");
  await expect(page).toHaveURL(/\/en\/admin\/users\/assignments/);
  await expect(
    page.getByRole("heading", { name: "Teacher assignments", exact: true }),
  ).toBeVisible();
}

test("Users keeps active navigation and assignment filters across tab history", async ({
  page,
}) => {
  await mockAssignments(page, twoAssignments());
  await openAssignments(page);
  const users = page.locator("aside:visible").getByRole("link", { name: "Users" });
  await expect(users).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Search").fill("sara");
  await page.getByRole("link", { name: "Staff", exact: true }).click();
  await expect(page).toHaveURL(/\/users\/staff$/);
  await expect(users).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page.getByLabel("Search")).toHaveValue("sara");
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Staff", exact: true })).toBeVisible();
  await users.click();
  await expect(page.getByRole("heading", { name: "Customers", exact: true })).toBeVisible();
  await page.goto("/en/admin/assignments");
  await expect(page).toHaveURL(/\/users\/assignments$/);
  await expect(page.getByRole("row")).toHaveCount(3);
});

test("lists the assignments, searches them and orders them by teacher", async ({ page }) => {
  await mockAssignments(page, twoAssignments());
  await openAssignments(page);

  await expect(page.getByText("2 children with a teacher")).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
  await expect(page.getByRole("cell", { name: /Adam R\..*one-to-one/ })).toBeVisible();
  await expect(page.getByText("Omar Haddad")).toBeVisible();
  await expect(page.getByLabel("School")).toBeDisabled();

  await page.getByRole("button", { name: "By teacher" }).click();
  await expect(page.getByRole("button", { name: "By teacher" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("row").nth(1)).toContainText("Omar Haddad");

  await page.getByLabel("Search").fill("sara");
  await expect(page.getByRole("row")).toHaveCount(2);
  await expect(page.getByText("Sara Mahmoud")).toBeVisible();
  await page.getByLabel("Search").fill("nobody");
  await expect(page.getByText("No assignment matches your search.")).toBeVisible();
});

test("assigns a teacher to one child, then undoes it", async ({ page }) => {
  const sent = await mockAssignments(page, twoAssignments());
  await openAssignments(page);

  await page.getByRole("button", { name: "Assign teacher" }).click();
  const dialog = page.getByRole("dialog", { name: "Assign teacher" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "One child" })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: "A class" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();

  await dialog.getByLabel("Teacher", { exact: true }).fill("lina.a@school.org");
  await dialog.getByLabel("Child", { exact: true }).focus();
  await expect(dialog.getByText("An ID has 24 characters")).toBeVisible();

  await dialog.getByLabel("Teacher", { exact: true }).fill(SARA);
  await dialog.getByLabel("Child", { exact: true }).fill(ADAM);
  await dialog.getByRole("button", { name: "Assign", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Sara Mahmoud.*is now the tutor of.*Adam R\./)).toBeVisible();
  await expect(page.getByText("3 children with a teacher")).toBeVisible();
  expect(sent).toContainEqual({
    method: "POST",
    path: "/api/v1/admin/teacher-assignments",
    body: { teacherId: SARA, childId: ADAM },
  });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(/Undone: .*Sara Mahmoud.*no longer teaches.*Adam R\./)).toBeVisible();
  await expect(page.getByText("2 children with a teacher")).toBeVisible();
  expect(sent).toContainEqual(
    expect.objectContaining({ method: "PATCH", path: expect.stringMatching(/\/end$/) }),
  );
});

test("shows the conflict and the unknown teacher the API answers with", async ({ page }) => {
  await mockAssignments(page, twoAssignments(), {
    create: ({ teacherId }) =>
      teacherId === OMAR
        ? { status: 409, body: { status: "fail", message: "This teacher already has this child" } }
        : { status: 404, body: { status: "fail", message: "Teacher not found" } },
  });
  await openAssignments(page);

  await page.getByRole("button", { name: "Assign teacher" }).click();
  const dialog = page.getByRole("dialog", { name: "Assign teacher" });
  await dialog.getByLabel("Teacher", { exact: true }).fill(OMAR);
  await dialog.getByLabel("Child", { exact: true }).fill(ADAM);
  await dialog.getByRole("button", { name: "Assign", exact: true }).click();

  await expect(dialog.getByRole("alert")).toContainText("This teacher already has this child");
  await expect(dialog.getByText("Change the teacher or the child to continue")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();

  // A change clears the conflict; an unknown teacher shows under its field.
  await dialog.getByLabel("Teacher", { exact: true }).fill("7e00000000000000000000ff");
  await dialog.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(dialog.getByText("No active teacher has this ID.")).toBeVisible();
});

test("changes a child's teacher, then removes one after confirming", async ({ page }) => {
  const sent = await mockAssignments(page, twoAssignments());
  await openAssignments(page);

  await page.getByRole("button", { name: "Change Adam R.'s teacher" }).click();
  const change = page.getByRole("dialog", { name: /Change .*Adam R\..*'s teacher/ });
  await expect(change.getByLabel("Child", { exact: true })).toHaveValue(ADAM);
  await change.getByLabel("Teacher", { exact: true }).fill(SARA);
  await change.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText(/Sara Mahmoud.*is now the tutor of.*Adam R\./)).toBeVisible();
  expect(sent).toContainEqual({
    method: "PATCH",
    path: "/api/v1/admin/teacher-assignments/a50000000000000000000001/end",
    body: null,
  });

  await page.getByRole("button", { name: "Remove Sara Mahmoud from Lina K." }).click();
  const remove = page.getByRole("dialog", { name: /Remove .*Sara Mahmoud.* from .*Lina K\./ });
  await expect(remove).toContainText("Their weekly lessons together are cancelled");
  await remove.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText(/Sara Mahmoud.*no longer teaches.*Lina K\./)).toBeVisible();
});

test("shows the empty state with its button", async ({ page }) => {
  await mockAssignments(page, []);
  await openAssignments(page);

  await expect(page.getByRole("heading", { name: "No teacher assignments yet" })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Assign teacher" }).last().click();
  await expect(page.getByRole("dialog", { name: "Assign teacher" })).toBeVisible();
});

test("offers to try again when the list does not load", async ({ page }) => {
  let fail = true;
  await mockAssignments(page, twoAssignments(), {
    list: () => (fail ? { status: 500, body: { status: "error" } } : undefined),
  });
  await openAssignments(page);

  await expect(page.getByText("The assignments did not load")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("2 children with a teacher")).toBeVisible();
});

test("explains when the account may not manage assignments", async ({ page }) => {
  await mockAssignments(page, [], { list: () => ({ status: 403 }) });
  await openAssignments(page);

  await expect(
    page.getByRole("heading", { name: "Teacher assignments are for platform admins only" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Assign teacher" })).toHaveCount(0);
});

test("reads right to left in Arabic", async ({ page }) => {
  await mockAssignments(page, twoAssignments());
  await openAssignments(page);
  await page.getByRole("link", { name: "العربية" }).first().click();

  await expect(page).toHaveURL(/\/ar\/admin\/users\/assignments/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "إسناد المعلّمين", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "حسب المعلّم" })).toBeVisible();
});
