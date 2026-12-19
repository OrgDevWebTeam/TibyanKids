import { type Page } from "@playwright/test";

/**
 * Opens `path` already signed in as `role`, as a returning person is: the session is kept on the
 * device before the page loads (`src/lib/session/session-store.ts`). It saves the sign-in page and
 * the home page on every test; the sign-in itself is covered by other tests. Each account
 * is kept once for the tab, so a test that ends the session stays signed out.
 */
export async function openSignedIn(page: Page, path: string, userId: string, role: string) {
  await page.addInitScript(
    (session) => {
      if (sessionStorage.getItem("e2e.signed-in." + session)) return;
      sessionStorage.setItem("e2e.signed-in." + session, "1");
      localStorage.setItem("tibyan.session.v1", session);
    },
    JSON.stringify({
      status: "signed-in",
      token: "e2e-token",
      account: { userId, roles: [role], familyId: null },
    }),
  );
  await page.goto(path);
}
