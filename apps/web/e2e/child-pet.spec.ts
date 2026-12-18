import { test, expect, type Page } from "@playwright/test";

// The child's space buddy (Figma "Child World · 6–8", section 4 · Pet), kept by the API
// (PUT /children/:id/pet). Synthetic data: the API answers are mocked.

const LAYLA = "c00000000000000000000001";

async function openDay(page: Page, pet: string | null, here?: string) {
  const state = { pet, saves: [] as unknown[], fail: true };
  const child = () => ({
    id: LAYLA,
    name: "Layla",
    gender: "female",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    ageBand: "6-8",
    status: "active",
    hasPin: true,
    pet: state.pet,
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const ok = (body: object) => route.fulfill({ json: { status: "success", ...body } });
    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    if (path === "/api/v1/children") return ok({ children: [child()] });
    if (path === `/api/v1/children/${LAYLA}`) return ok({ child: child() });
    if (path === `/api/v1/children/${LAYLA}/pet` && request.method() === "PUT") {
      const body = request.postDataJSON() as { pet: string };
      state.saves.push(body);
      if (state.fail) return route.fulfill({ status: 500, json: { message: "Failed" } });
      state.pet = body.pet;
      return ok(body);
    }
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (path.endsWith("/pin/verify")) return ok({ ok: true });
    if (path.endsWith("/placement")) return ok({ tracks: [] });
    if (path === "/api/v1/quran/ayat") return ok({ ayat: [] });
    if (path.endsWith("/today"))
      return ok({ plan: { date: "2026-12-11", timeZone: "Asia/Amman", items: [] } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  if (here) {
    await page.addInitScript(
      ([id, kept]) => localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [id!]: kept })),
      [LAYLA, here],
    );
  }
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await page
    .getByRole("link", { name: /Enter child interface/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  return state;
}

test.describe("The space buddy", () => {
  test.use({ viewport: { width: 1440, height: 1024 } });

  test("is asked for once, and saved by the API", async ({ page }) => {
    const state = await openDay(page, null);
    await expect(page).toHaveURL(/\/en\/pet$/, { timeout: 20000 });
    await page.getByRole("radio", { name: "Bird" }).check({ force: true });
    await page.getByRole("button", { name: "Choose Bird" }).click();
    // Not saved: the child stays here and tries again.
    await expect(page.getByRole("alert")).toBeVisible();
    state.fail = false;
    await page.getByRole("button", { name: "Choose Bird" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    expect(state.saves).toEqual([{ pet: "bird" }, { pet: "bird" }]);
  });

  test("comes with the child to a new device", async ({ page }) => {
    const state = await openDay(page, "dog");
    await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
    expect(await page.evaluate(() => localStorage.getItem("tibyan.pets.v1"))).toContain("dog");
    expect(state.saves).toEqual([]);
  });

  test("chosen before the API kept it, goes to the API", async ({ page }) => {
    const state = await openDay(page, null, "cat");
    await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
    await expect.poll(() => state.saves[0]).toEqual({ pet: "cat" });
  });
});
