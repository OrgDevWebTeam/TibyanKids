import { describe, expect, it } from "vitest";
import { type FamilyAccount, accountChanges, passwordProblem } from "./family-account";

const account: FamilyAccount = {
  name: "Amina Al-Hassan",
  email: "amina@example.com",
  country: null,
  locale: "en",
  joinedAt: "2026-09-01T09:00:00.000Z",
  passwordChangedAt: null,
  notifications: {
    dailyReminder: true,
    weeklyReport: true,
    teacherNotes: true,
    productNews: false,
  },
};

describe("accountChanges", () => {
  it("sends nothing when nothing changed", () => {
    expect(
      accountChanges(account, { name: " Amina Al-Hassan ", country: "", locale: "en" }),
    ).toEqual({});
  });

  it("sends only the fields that changed, the name trimmed", () => {
    expect(accountChanges(account, { name: " Amina H ", country: "AE", locale: "ar" })).toEqual({
      name: "Amina H",
      country: "AE",
      locale: "ar",
    });
  });

  it("never sends an empty country, which the API cannot save", () => {
    const withCountry = { ...account, country: "JO" };
    expect(accountChanges(withCountry, { name: account.name, country: "", locale: "en" })).toEqual(
      {},
    );
  });
});

describe("passwordProblem", () => {
  it("reads 403 as a wrong current password and 429 as too many tries", () => {
    expect(passwordProblem({ kind: "forbidden", status: 403 })).toBe("wrong");
    expect(passwordProblem({ kind: "rate-limited", status: 429 })).toBe("too-many");
    expect(passwordProblem({ kind: "conflict", status: 409 })).toBe("failed");
    expect(passwordProblem({ kind: "network" })).toBe("failed");
  });
});
