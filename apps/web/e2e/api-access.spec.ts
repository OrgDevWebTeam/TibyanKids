import { test, expect } from "@playwright/test";

// These requests go through the web server (port 3000), so they also prove
// that the /api proxy reaches the API.
const protectedPaths = [
  "/api/v1/children",
  "/api/v1/consents",
  "/api/v1/tasks",
  "/api/v1/notifications",
  "/api/v1/admin",
  "/api/v1/families/me",
  "/api/v1/families/me/export",
  "/api/v1/content/reports",
  "/api/v1/teacher/group-sessions",
];

for (const path of protectedPaths) {
  test(`${path} refuses requests without a login`, async ({ request }) => {
    const res = await request.get(path);
    expect([401, 403]).toContain(res.status());
  });
}
