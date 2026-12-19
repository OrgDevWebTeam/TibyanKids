import { test, expect } from "@playwright/test";

// A new address for every run, so the test can be repeated on the same database.
const email = `e2e-parent-${Date.now()}@example.test`;
const password = "Correct-Horse-Battery-9"; // must satisfy registerSchema

const registerBody = {
  name: "E2E Parent",
  email,
  password,
  country: "JO", // must be accepted by registerSchema
  policyVersion: "1", // must match the current policy version
};

test.describe.configure({ mode: "serial" });

let token = "";

test("a parent can register", async ({ request }) => {
  const res = await request.post("/api/v1/auth/register", { data: registerBody });
  expect(res.status(), await res.text()).toBe(201);
  const body = await res.json();
  expect(body.user.role).toBe("parent");
  expect(body.family.id).toBeTruthy();
  token = body.token;
});

test("logging in before the email is verified only opens the code page", async ({ request }) => {
  const res = await request.post("/api/v1/auth/login", { data: { email, password } });
  expect(res.status()).toBe(403);
  const body = await res.json();
  expect(body.error).toBe("email_not_verified");
  expect(body.token).toBeTruthy();
});

test("a wrong password is refused", async ({ request }) => {
  const res = await request.post("/api/v1/auth/login", {
    data: { email, password: "wrong-password-123" },
  });
  expect(res.status(), await res.text()).toBe(401);
});

test("an unverified parent cannot list children", async ({ request }) => {
  const res = await request.get("/api/v1/children", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(403);
});

test("an unverified parent cannot add a child (FR-AUTH-001)", async ({ request }) => {
  const res = await request.post("/api/v1/children", {
    headers: { Authorization: `Bearer ${token}` },
    data: {},
  });
  expect(res.status(), await res.text()).toBe(403);
});
