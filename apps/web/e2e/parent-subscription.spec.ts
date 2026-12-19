import { test, expect, type Page, type Route } from "@playwright/test";

// Subscription (Figma "Parent Dashboard", sections 12 and 12A) with synthetic data: the API answers
// are mocked, PayPal's page too. The design's own example: Family, paid until 18 December 2026,
// seen on 2 December. Unanswered calls get a 404.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};
const KIDS = [
  { id: "c00000000000000000000001", name: "Layla" },
  { id: "c00000000000000000000002", name: "Yusuf" },
].map((kid) => ({
  ...kid,
  dateOfBirth: "2019-05-01T00:00:00.000Z",
  ageBand: "6-8",
  status: "active",
  hasPin: true,
}));

const OFFERS = [
  { key: "starter", monthlyCents: 900, yearlyCents: 8100, children: 1, tracks: 2, sessions: 2 },
  { key: "family", monthlyCents: 1900, yearlyCents: 17100, children: 5, tracks: 4, sessions: 4 },
  {
    key: "family_plus",
    monthlyCents: 2900,
    yearlyCents: 26100,
    children: 5,
    tracks: 4,
    sessions: 8,
  },
].map((offer) => ({
  ...offer,
  perChild: offer.key !== "starter",
  teacherReview: offer.key === "family_plus",
}));
const CATALOG = {
  currency: "USD",
  plans: OFFERS,
  custom: { trackCents: 400, sessionCents: 300, maxChildren: 5, maxSessions: 40 },
  cycles: [
    { key: "monthly", months: 1, discount: 0, customOnly: false },
    { key: "six_months", months: 6, discount: 15, customOnly: true },
    { key: "yearly", months: 12, discount: 25, customOnly: false },
  ],
};

const plan = (key: string, cycle = "monthly") => {
  const { yearlyCents, ...offer } = OFFERS.find((item) => item.key === key) ?? OFFERS[0]!;
  const priceCents = cycle === "yearly" ? yearlyCents : offer.monthlyCents;
  return { ...offer, cycle, priceCents, trackList: [] };
};
const END = "2026-12-18T12:00:00.000Z";
const NEXT = "2027-01-02T12:00:00.000Z";

const ACTIVE = {
  status: "active",
  plan: plan("family"),
  pendingPlan: null,
  periodStart: "2026-11-18T12:00:00.000Z",
  periodEnd: END,
  trial: false,
  pausesAt: null,
  pausedFrom: null,
  resumesAt: null,
  nextPaymentAt: END,
  nextPaymentCents: 1900,
};
const METHOD = {
  id: "a00000000000000000000001",
  provider: "paypal",
  label: "sa•••@example.com",
  brand: null,
  expiry: null,
  isDefault: true,
};
const CARD = {
  ...METHOD,
  id: "a00000000000000000000003",
  provider: "card",
  label: "Visa •••• 1111",
  brand: "VISA",
  expiry: "2030-12",
};
const payment = (changes = {}) => ({
  id: "b00000000000000000000001",
  kind: "renewal",
  status: "paid",
  date: "2026-11-18T12:00:00.000Z",
  plan: plan("family"),
  amountCents: 1900,
  refundedCents: 0,
  receiptNumber: "TK-2026-000001",
  paidWith: "PayPal (sa•••@example.com)",
  billedTo: null,
  ...changes,
});

type State = {
  billing: Record<string, unknown>;
  payments: unknown[];
  quote: Record<string, unknown>;
  /** How each press of Pay ends, in order. */
  answers: ((route: Route) => Promise<void> | void)[];
  sent: { path: string; body: unknown }[];
};

/** The parent's API. A test changes the returned state to say what the API answers next. */
async function openSubscription(
  page: Page,
  { subscription, methods = [METHOD], ...rest }: Record<string, unknown>,
  path = "",
  locale = "en",
): Promise<State> {
  const state: State = {
    billing: {
      payments: "live",
      cards: null,
      wallets: [],
      trialDays: 0,
      subscription,
      paymentPending: false,
      methods,
      details: null,
      ...rest,
    },
    payments: subscription ? [payment()] : [],
    quote: {},
    answers: [],
    sent: [],
  };
  const ROOT = "/api/v1/families/me/subscription";
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    if (url === "/api/v1/auth/login")
      return route.fulfill({ json: { status: "success", ...PARENT } });
    if (url === "/api/v1/children")
      return route.fulfill({ json: { status: "success", children: KIDS } });
    if (!url.startsWith(ROOT)) return route.fulfill({ status: 404, json: { message: "None" } });

    const action = url.slice(ROOT.length);
    if (action === "/plans") return route.fulfill({ json: CATALOG });
    if (action === "/payments") return route.fulfill({ json: { payments: state.payments } });
    if (action === "/quote") return route.fulfill({ json: { quote: state.quote } });
    if (request.method() !== "GET")
      state.sent.push({ path: action, body: request.postDataJSON() as unknown });
    const answer = request.method() === "GET" ? undefined : state.answers.shift();
    return answer ? answer(route) : route.fulfill({ json: state.billing });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard/, { timeout: 20000 });
  await page.goto(`/${locale}/dashboard/subscription${path}`);
  return state;
}

const main = (page: Page) => page.getByRole("main");

test("chooses a plan, adds PayPal, pays and sees the receipt", async ({ page }) => {
  const state = await openSubscription(page, { subscription: null, methods: [] });
  await expect(page.getByRole("link", { name: "Subscription", exact: true })).toBeVisible();
  // No empty page first: the plans are here at once, with one recommended and a custom one
  await expect(main(page).getByRole("heading", { level: 1, name: "Choose a plan" })).toBeVisible();
  await expect(main(page).getByText("Recommended")).toHaveCount(1);
  await expect(main(page).getByRole("link", { name: "Customise your plan" })).toHaveAttribute(
    "href",
    /\/subscription\/custom$/,
  );

  // Each plan's own button goes to the checkout, monthly or yearly
  const family = main(page).getByRole("link", { name: "Choose Family", exact: true });
  await main(page).locator("label", { hasText: "Yearly" }).click();
  await expect(family).toHaveAttribute("href", /review\?key=family&cycle=yearly$/);
  await main(page).locator("label", { hasText: "Monthly" }).click();
  await expect(main(page).getByRole("link", { name: "Choose Starter" })).toHaveAttribute(
    "href",
    /review\?key=starter&cycle=monthly$/,
  );
  state.quote = {
    kind: "start",
    plan: plan("family"),
    todayCents: 1900,
    creditCents: 0,
    unusedDays: 0,
    startsAt: "2026-12-02T12:00:00.000Z",
    nextPaymentAt: NEXT,
    nextPaymentCents: 1900,
  };
  await family.click();
  const order = main(page).getByRole("region", { name: "Order summary" });
  await expect(order).toContainText("2 January 2027");
  await expect(order).toContainText("$19.00 / month");
  // No way to pay chosen yet
  await expect(main(page).getByRole("button", { name: "Pay $19.00" })).toBeDisabled();

  // PayPal's page is this app's return page here, as the API's mock does
  await main(page).getByRole("radio", { name: "PayPal" }).check();
  // Cancel stays here, and a late answer opens nothing
  let answerLate = () => {};
  state.answers.push(async (route) => {
    await new Promise<void>((resolve) => (answerLate = resolve));
    await route.fulfill({ status: 201, json: { approveUrl: new URL("/en", page.url()).href } });
  });
  await main(page).getByRole("button", { name: "Continue to PayPal" }).click();
  await expect(main(page).getByRole("heading", { name: "Taking you to PayPal" })).toBeFocused();
  await main(page).getByRole("button", { name: "Cancel" }).click();
  answerLate();
  await expect(main(page).getByRole("radio", { name: "PayPal" })).toBeChecked();
  const back = "/en/dashboard/subscription/paypal?result=approved";
  state.answers.push((route) =>
    route.fulfill({ status: 201, json: { approveUrl: new URL(back, page.url()).href } }),
  );
  state.billing.methods = [METHOD];
  await main(page).getByRole("button", { name: "Continue to PayPal" }).click();
  await expect(page.getByText("Nothing is charged yet. Tap Pay to finish.")).toBeVisible();
  await expect(page).toHaveURL(/\/subscription\/review\?key=family&cycle=monthly/);
  await expect(main(page).getByRole("radio", { name: "sa•••@example.com" })).toBeChecked();
  expect(state.sent.filter(({ path }) => path === "/methods/finish")).toHaveLength(1);

  const subscription = { ...ACTIVE, periodEnd: NEXT, nextPaymentAt: NEXT };
  state.answers.push((route) =>
    route.fulfill({
      json: { ...state.billing, subscription, payment: payment({ kind: "start" }) },
    }),
  );
  await main(page).getByRole("button", { name: "Pay $19.00" }).click();
  await expect(main(page).getByRole("heading", { name: "Payment received" })).toBeVisible();
  await expect(main(page)).toContainText("Your Family plan is active.");
  await expect(main(page)).toContainText("2 January 2027");
  await expect(main(page).getByRole("link", { name: "Back to dashboard" })).toBeVisible();
  expect(state.sent.at(-1)?.body).toMatchObject({
    plan: { key: "family", cycle: "monthly" },
    expectedTodayCents: 1900,
  });

  await main(page).getByRole("button", { name: "View receipt" }).click();
  await expect(page.getByRole("dialog")).toContainText("TK-2026-000001");
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
});

const QUOTE = {
  kind: "start",
  plan: plan("family"),
  todayCents: 1900,
  creditCents: 0,
  unusedDays: 0,
  startsAt: "2026-12-02T12:00:00.000Z",
  nextPaymentAt: NEXT,
  nextPaymentCents: 1900,
};
const REVIEW = "/en/dashboard/subscription/review?key=family&cycle=monthly";
const setupStarted = (route: Route) => route.fulfill({ status: 201, json: { setupToken: "S-1" } });

/** PayPal's script with fields of our own: a field is right from its third letter. */
const PAYPAL_SCRIPT = `
  window.paypal = { CardFields(options) {
    const inputs = {};
    const field = (name) => ({ placeholder }) => ({
      async render(box) {
        const input = document.createElement("input");
        input.setAttribute("aria-label", "PayPal " + name);
        input.placeholder = placeholder;
        Object.entries(options.style.input).forEach(([key, value]) => input.style.setProperty(key, value));
        input.style.margin = "6px";
        input.style.width = "calc(100% - 12px)";
        input.oninput = () => options.inputEvents.onChange(state());
        inputs[name] = input;
        box.append(input);
      },
      focus: () => inputs[name].focus(),
      close: () => inputs[name]?.remove(),
    });
    const one = (name) => ({ isEmpty: !inputs[name].value, isValid: inputs[name].value.length > 2 });
    const state = () => ({ fields: {
      cardNumberField: one("number"), cardExpiryField: one("expiry"),
      cardCvvField: one("cvv"), cardNameField: one("name"),
    } });
    return {
      isEligible: () => true,
      getState: async () => state(),
      submit: async () => {
        try { options.onApprove({ vaultSetupToken: await options.createVaultSetupToken() }); }
        catch (error) { options.onError(error); }
      },
      NumberField: field("number"), ExpiryField: field("expiry"),
      CVVField: field("cvv"), NameField: field("name"),
    };
  } };`;

test("pays with a card in PayPal's own fields, in one press", async ({ page }) => {
  let address = "";
  await page.route("https://www.paypal.com/sdk/js?**", (route) => {
    address = route.request().url();
    return route.fulfill({ contentType: "text/javascript", body: PAYPAL_SCRIPT });
  });
  const state = await openSubscription(page, {
    subscription: null,
    methods: [],
    cards: { clientId: "public-id" },
  });
  state.quote = QUOTE;
  await page.goto(REVIEW);
  await expect(main(page).getByRole("radio", { name: "Credit or debit card" })).toBeChecked();
  const pay = main(page).getByRole("button", { name: "Pay $19.00" });
  const number = main(page).getByLabel("PayPal number");
  await expect(number).toHaveCount(1);
  expect(new URL(address).searchParams.get("client-id")).toBe("public-id");
  expect(new URL(address).searchParams.get("components")).toBe("card-fields");

  // Nothing is sent while the card is not right
  await pay.click();
  await expect(main(page).getByText("Check the card number.")).toBeVisible();
  await expect(number).toBeFocused();
  expect(state.sent).toEqual([]);
  await number.fill("4111");
  await expect(main(page).getByText("Check the card number.")).toBeHidden();
  await main(page).getByLabel("PayPal expiry").fill("12/30");
  await main(page).getByLabel("PayPal cvv").fill("123");

  // The bank refuses the card: the form stays, and says so
  state.answers.push(setupStarted, (route) =>
    route.fulfill({ status: 409, json: { message: "No", error: "not_approved" } }),
  );
  await pay.click();
  await expect(main(page).getByRole("alert")).toContainText("We couldn't use this card.");
  await expect(number).toHaveValue("4111");

  const subscription = { ...ACTIVE, periodEnd: NEXT, nextPaymentAt: NEXT };
  const paid = payment({ kind: "start", paidWith: CARD.label });
  const saved = { methods: [CARD], methodId: CARD.id };
  state.answers.push(
    setupStarted,
    (route) => route.fulfill({ json: { ...state.billing, ...saved } }),
    (route) =>
      route.fulfill({ json: { ...state.billing, methods: [CARD], subscription, payment: paid } }),
  );
  await pay.click();
  await expect(main(page).getByRole("heading", { name: "Payment received" })).toBeVisible();
  await expect(main(page)).toContainText("Visa •••• 1111");
  expect(state.sent.map(({ path }) => path)).toEqual([
    "/methods",
    "/methods/finish",
    "/methods",
    "/methods/finish",
    "/change",
  ]);
  expect(JSON.stringify(state.sent)).not.toContain("4111");
});

test("a declined card stays saved, so another try does not save it twice", async ({ page }) => {
  const state = await openSubscription(page, {
    subscription: null,
    methods: [],
    cards: { clientId: null },
  });
  state.quote = QUOTE;
  await page.goto(REVIEW);
  const saved = { methods: [CARD], methodId: CARD.id };
  const declined = payment({ status: "failed", receiptNumber: null });
  state.answers.push(
    setupStarted,
    (route) => route.fulfill({ json: { ...state.billing, ...saved } }),
    (route) => route.fulfill({ json: { ...state.billing, methods: [CARD], payment: declined } }),
  );
  // Nothing is sent before the card is right
  await main(page).getByRole("button", { name: "Pay $19.00" }).click();
  await expect(main(page).getByLabel("Card number")).toBeFocused();
  await expect(main(page)).toContainText("Check the card number.");
  await main(page).getByLabel("Card number").pressSequentially("4000000000000002");
  await main(page).getByLabel("Expiry date").pressSequentially("1230");
  await main(page).getByLabel("Security code").fill("123");
  await expect(main(page).getByLabel("Card number")).toHaveValue("4000 0000 0000 0002");
  await main(page).getByRole("button", { name: "Pay $19.00" }).click();
  await expect(main(page)).toContainText("The payment was declined, so nothing was charged.");
  expect(state.sent[0]?.body).toEqual({
    language: "en",
    type: "card",
    testCard: { brand: "VISA", last_digits: "0002", expiry: "2030-12" },
  });
  state.answers.push((route) =>
    route.fulfill({
      json: { ...state.billing, methods: [CARD], subscription: ACTIVE, payment: payment() },
    }),
  );
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page).getByRole("heading", { name: "Payment received" })).toBeVisible();
  expect(state.sent.map(({ path }) => path)).toEqual([
    "/methods",
    "/methods/finish",
    "/change",
    "/change",
  ]);
});

test("a new card pays a plan that is due, once", async ({ page }) => {
  const state = await openSubscription(page, {
    subscription: { ...ACTIVE, status: "past_due" },
    cards: { clientId: null },
  });
  state.quote = { ...QUOTE, kind: "due" };
  await page.goto(REVIEW);
  await main(page).getByRole("radio", { name: "Credit or debit card" }).check();
  await expect(main(page)).toContainText("We'll then take the $19.00 that is due.");
  state.answers.push(setupStarted, (route) => {
    Object.assign(state.billing, { subscription: ACTIVE, methods: [METHOD, CARD] });
    return route.fulfill({ json: { ...state.billing, methodId: CARD.id } });
  });
  await main(page).getByRole("button", { name: "Use a test card" }).click();
  await main(page).getByRole("button", { name: "Pay $19.00" }).click();
  await expect(page).toHaveURL(/\/dashboard\/subscription(\?|$)/);
  // The API paid when the card was saved: the app must not ask for a second payment
  expect(state.sent.map(({ path }) => path)).toEqual(["/methods", "/methods/finish"]);
});

test("pays with a pretend Google Pay after its window is confirmed", async ({ page }) => {
  const state = await openSubscription(page, {
    subscription: null,
    methods: [],
    cards: { clientId: null },
    wallets: ["google_pay", "apple_pay"],
  });
  state.quote = QUOTE;
  await page.goto(REVIEW);
  await expect(main(page).getByRole("radio", { name: "Apple Pay" })).toBeVisible();
  await main(page).getByRole("radio", { name: "Google Pay" }).check();
  await main(page).getByRole("button", { name: "Pay with Google Pay" }).click();
  const sheet = page.getByRole("dialog", { name: "Pay with Google Pay" });
  await expect(sheet).toContainText("No money moves.");
  expect(state.sent).toEqual([]);

  const label = "Google Pay (Visa •••• 1111)";
  const google = { ...CARD, provider: "google_pay", label, brand: null, expiry: null };
  const paid = payment({ kind: "start", paidWith: label });
  const methods = [google];
  state.answers.push(
    setupStarted,
    (route) => route.fulfill({ json: { ...state.billing, methods, methodId: google.id } }),
    (route) =>
      route.fulfill({ json: { ...state.billing, methods, subscription: ACTIVE, payment: paid } }),
  );
  await sheet.getByRole("button", { name: "Pay $19.00" }).click();
  await expect(main(page).getByRole("heading", { name: "Payment received" })).toBeVisible();
  await expect(main(page)).toContainText(label);
  expect(state.sent[0]?.body).toEqual({ language: "en", type: "google_pay" });
});

test("offers PayPal when PayPal's card fields cannot open", async ({ page }) => {
  await page.route("https://www.paypal.com/**", (route) => route.abort());
  const state = await openSubscription(page, {
    subscription: null,
    methods: [],
    cards: { clientId: "public-id" },
  });
  state.quote = QUOTE;
  await page.goto(REVIEW);
  await expect(main(page)).toContainText("Cards aren't available right now.");
  await main(page).getByRole("radio", { name: "PayPal" }).check();
  await expect(main(page).getByRole("button", { name: "Continue to PayPal" })).toBeEnabled();
});

test("adds a card on the payment methods page, and marks an expired one", async ({ page }) => {
  const old = { ...CARD, id: "a00000000000000000000004", expiry: "2020-01", isDefault: false };
  const state = await openSubscription(
    page,
    { subscription: ACTIVE, methods: [METHOD, old], cards: { clientId: null } },
    "/payment-methods",
  );
  const visa = main(page).getByRole("listitem").filter({ hasText: "Visa" });
  await expect(visa).toContainText("Expired");
  await main(page).getByRole("button", { name: "Add payment method" }).click();
  const adding = main(page).getByRole("region", { name: "Add a payment method" });
  await adding.getByRole("button", { name: "Use a test card" }).click();
  const added = { ...CARD, isDefault: false };
  state.answers.push(setupStarted, (route) =>
    route.fulfill({ json: { ...state.billing, methods: [METHOD, added], methodId: added.id } }),
  );
  await adding.getByRole("button", { name: "Save card" }).click();
  await expect(main(page)).toContainText("Your card is saved.");
  await expect(adding).toBeHidden();
  await expect(visa).toContainText("Expires 12/30");
  expect(state.sent[0]).toEqual({
    path: "/methods",
    body: {
      language: "en",
      type: "card",
      testCard: { brand: "VISA", last_digits: "1111", expiry: "2030-12" },
    },
  });
});

test("tries the same payment again after a lost answer, and a new one after a refusal", async ({
  page,
}) => {
  const state = await openSubscription(page, { subscription: null });
  state.quote = {
    kind: "start",
    plan: plan("family"),
    todayCents: 1900,
    creditCents: 0,
    unusedDays: 0,
    startsAt: END,
    nextPaymentAt: NEXT,
    nextPaymentCents: 1900,
  };
  await page.goto("/en/dashboard/subscription/review?key=family&cycle=monthly");
  const pay = main(page).getByRole("button", { name: /^(Pay|Try again)/ });

  state.answers.push((route) => route.abort());
  await pay.click();
  await expect(page.getByRole("alert")).toContainText("you won't pay twice");
  const declined = payment({ status: "failed", receiptNumber: null });
  state.answers.push((route) => route.fulfill({ json: { ...state.billing, payment: declined } }));
  await pay.click();
  await expect(main(page)).toContainText("The payment was declined, so nothing was charged.");
  await main(page).getByRole("button", { name: "Use another method" }).click();
  await expect(main(page).getByRole("radio", { name: "Another PayPal account" })).toBeVisible();
  state.answers.push((route) =>
    route.fulfill({ json: { ...state.billing, subscription: ACTIVE, payment: payment() } }),
  );
  await pay.click();
  await expect(main(page).getByRole("heading", { name: "Payment received" })).toBeVisible();

  const ids = state.sent.map(({ body }) => (body as { requestId: string }).requestId);
  expect(ids[0]).toBe(ids[1]);
  expect(ids[1]).not.toBe(ids[2]);
});

test("pays a plan that is due with another account, only when Pay is pressed", async ({ page }) => {
  const other = {
    ...METHOD,
    id: "a00000000000000000000002",
    label: "om•••@example.com",
    isDefault: false,
  };
  const overdue = { ...ACTIVE, status: "past_due" };
  const state = await openSubscription(page, { subscription: overdue, methods: [METHOD, other] });
  state.quote = {
    kind: "start",
    plan: plan("family"),
    todayCents: 1900,
    creditCents: 0,
    unusedDays: 0,
    startsAt: END,
    nextPaymentAt: NEXT,
    nextPaymentCents: 1900,
  };
  await page.goto("/en/dashboard/subscription/review?key=family&cycle=monthly");
  await main(page).getByRole("radio", { name: "Another PayPal account" }).check();
  await expect(main(page)).toContainText("We'll then take the $19.00 that is due");
  await main(page).getByRole("radio", { name: "om•••@example.com" }).check();
  expect(state.sent).toEqual([]);

  state.answers.push((route) => {
    state.billing.subscription = ACTIVE;
    return route.fulfill({ json: state.billing });
  });
  await main(page).getByRole("button", { name: "Pay $19.00" }).click();
  await expect(page).toHaveURL(/\/dashboard\/subscription(\?|$)/);
  expect(state.sent.map(({ path }) => path)).toEqual([`/methods/${other.id}/default`]);
});

test("upgrades for the days that are left, and says what it costs first", async ({ page }) => {
  const state = await openSubscription(page, { subscription: ACTIVE }, "/plans");
  state.quote = {
    kind: "upgrade",
    plan: plan("family_plus"),
    todayCents: 533,
    creditCents: 0,
    unusedDays: 16,
    startsAt: "2026-12-02T12:00:00.000Z",
    nextPaymentAt: END,
    nextPaymentCents: 2900,
  };
  await expect(main(page).getByRole("button", { name: "Your current plan" })).toBeDisabled();
  const now = main(page).getByRole("region", { name: "Your plan", exact: true });
  await expect(now).toContainText("Family, monthly · $19 / month");
  await expect(now).toContainText("Next payment: $19.00 on 18 December 2026");
  // The family has the recommended plan already
  await expect(main(page).getByText("Recommended")).toHaveCount(0);
  await main(page).getByRole("button", { name: "Upgrade to Family+" }).click();
  const dialog = page.getByRole("dialog", { name: "Upgrade to Family+?" });
  await expect(dialog).toContainText("$10.00 more a month");
  await expect(dialog).toContainText("$5.33 for the 16 days until 18 December 2026");
  await expect(dialog).toContainText("$29.00 on 18 December 2026");

  const subscription = { ...ACTIVE, plan: plan("family_plus"), nextPaymentCents: 2900 };
  const paid = payment({ kind: "upgrade", amountCents: 533 });
  state.answers.push((route) => {
    // The page reads the account again when it changes, so the new plan has to stay
    state.billing.subscription = subscription;
    return route.fulfill({ json: { ...state.billing, payment: paid } });
  });
  await dialog.getByRole("button", { name: "Upgrade and pay $5.33" }).click();
  const done = page.getByRole("dialog", { name: "Welcome to Family+" });
  await expect(done).toContainText("Paid today");
  await done.getByRole("link", { name: "Go to my plan" }).click();
  await expect(main(page).getByRole("heading", { name: "Family+", exact: true })).toBeVisible();
});

test("moves to a smaller plan later, and can stay instead", async ({ page }) => {
  const state = await openSubscription(page, { subscription: ACTIVE }, "/plans");
  state.quote = {
    kind: "scheduled",
    plan: plan("starter"),
    todayCents: 0,
    creditCents: 0,
    unusedDays: 0,
    startsAt: END,
    nextPaymentAt: END,
    nextPaymentCents: 900,
  };
  await main(page).getByRole("button", { name: "Downgrade to Starter" }).click();
  const dialog = page.getByRole("dialog", { name: "Move to Starter?" });
  await expect(dialog).toContainText("18 December 2026. You keep Family until then.");
  await expect(dialog).toContainText("You have 2 children, and Starter covers 1 child.");
  state.billing.subscription = { ...ACTIVE, pendingPlan: plan("starter"), nextPaymentCents: 900 };
  await dialog.getByRole("button", { name: "Move to Starter" }).click();
  await page.getByRole("link", { name: "Go to my plan" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const notice = main(page).getByRole("status").filter({ hasText: "You'll move to Starter" });
  await expect(notice).toBeVisible();

  state.billing.subscription = ACTIVE;
  await notice.getByRole("button", { name: "Keep Family instead" }).click();
  await expect(main(page)).toContainText("Your next payment is $19.00 on 18 December 2026.");
  expect(state.sent.at(-1)?.path).toBe("/pending-change");
});

test("cancels in three steps, and resumes", async ({ page }) => {
  const state = await openSubscription(page, { subscription: ACTIVE });
  await main(page).getByRole("link", { name: "Cancel subscription" }).click();
  await expect(main(page)).toContainText("What ends on 18 December 2026");
  await expect(main(page)).toContainText("All 4 learning tracks for");
  await expect(main(page)).toContainText("Starter is $9 a month for 1 child.");
  await main(page).getByRole("button", { name: "Continue to cancel" }).click();
  await main(page).getByRole("radio", { name: "It costs too much" }).check();
  await main(page).getByRole("button", { name: "Continue", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel your Family plan?" });

  state.answers.push((route) => route.fulfill({ status: 500, json: { message: "Error" } }));
  await dialog.getByRole("button", { name: "Cancel subscription" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Your plan is still active.");
  state.billing.subscription = {
    ...ACTIVE,
    status: "cancelled",
    nextPaymentAt: null,
    nextPaymentCents: null,
  };
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(
    main(page).getByRole("heading", { name: "Your subscription is cancelled" }),
  ).toBeVisible();
  expect(state.sent.at(-1)).toEqual({
    path: "/cancel",
    body: { reason: "too_expensive", details: "" },
  });

  await main(page).getByRole("link", { name: "Go to my plan" }).click();
  await expect(main(page)).toContainText("None. You won't be charged again.");
  state.billing.subscription = ACTIVE;
  await main(page).getByRole("button", { name: "Resume subscription" }).click();
  await expect(main(page)).toContainText("Welcome back. Your plan is active");
});

test("pauses instead of cancelling", async ({ page }) => {
  const state = await openSubscription(page, { subscription: ACTIVE }, "/cancel");
  await main(page).getByRole("button", { name: "Pause my plan" }).click();
  const dialog = page.getByRole("dialog", { name: "Pause your plan" });
  await dialog.getByRole("radio", { name: "2 months, back on 18 February 2027" }).check();
  const back = "2027-02-18T12:00:00.000Z";
  state.billing.subscription = { ...ACTIVE, pausesAt: END, resumesAt: back, nextPaymentAt: back };
  await dialog.getByRole("button", { name: "Pause for 2 months" }).click();
  await expect(main(page)).toContainText("Your plan will pause on 18 December 2026");
  expect(state.sent.at(-1)).toEqual({ path: "/pause", body: { months: 2 } });
});

test("waits for a payment that is being confirmed instead of offering plans", async ({ page }) => {
  await openSubscription(page, { subscription: null, paymentPending: true }, "/plans");
  await expect(main(page)).toContainText("We're confirming your payment");
  await expect(page).toHaveURL(/\/dashboard\/subscription(\?|$)/);
  await expect(main(page).getByRole("list", { name: "Plans" })).toHaveCount(0);
});

test("says what is wrong when a payment did not go through", async ({ page }) => {
  await openSubscription(page, {
    subscription: {
      ...ACTIVE,
      status: "past_due",
      periodEnd: "2026-12-01T12:00:00.000Z",
      nextPaymentAt: "2026-12-04T12:00:00.000Z",
    },
  });
  await expect(page.getByRole("alert")).toContainText("We'll try again on 4 December 2026.");
  const billing = main(page).getByRole("region", { name: "Billing", exact: true });
  await expect(billing).toContainText(/Payment due\$19\.00\s*1 December 2026/);
  await expect(main(page)).toContainText("Past due");
});

test("prices a custom plan as it is built", async ({ page }) => {
  await openSubscription(page, { subscription: null }, "/custom");
  const price = main(page).getByRole("region", { name: "Your price" });
  await expect(price.getByRole("button", { name: "Continue with custom plan" })).toBeDisabled();
  for (const track of ["Quran", "Arabic", "Faith"])
    await main(page).locator("label", { hasText: track }).click();
  await main(page).getByRole("button", { name: "Children: one more" }).click();
  for (let i = 0; i < 6; i++)
    await main(page).getByRole("button", { name: "Live sessions: one more" }).click();
  await main(page).locator("label", { hasText: "6 months" }).click();
  await expect(price.getByRole("status")).toContainText("$35.70");
  await expect(price.getByRole("status")).toContainText("Billed $214.20 every 6 months");
  await expect(price.getByRole("link", { name: "Continue with custom plan" })).toHaveAttribute(
    "href",
    /review\?key=custom&cycle=six_months&tracks=quran\.arabic\.faith&children=2&sessions=6/,
  );
});

test("fits a phone in Arabic, page by page", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openSubscription(page, { subscription: ACTIVE }, "", "ar");
  await expect(main(page).getByRole("heading", { name: "العائلة" })).toBeVisible();
  for (const path of ["", "/plans", "/custom", "/payment-methods", "/receipts", "/cancel"]) {
    await page.goto(`/ar/dashboard/subscription${path}`);
    await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, path || "/").toBeLessThanOrEqual(0);
  }
});
