import { describe, expect, it } from "vitest";
import { type ContentAdminAccount, isNewEmail, nameChange } from "./content-admin-account";

// Synthetic account only
const account: ContentAdminAccount = {
  name: "Huda K.",
  email: "huda@example.com",
  locale: "en",
  joinedAt: "2025-09-02T08:00:00.000Z",
  passwordChangedAt: null,
  notifications: { reviewDecisions: true, contentReports: true, productNews: false },
};

describe("the content admin's edit form", () => {
  it("saves the name only when it changed, trimmed", () => {
    expect(nameChange(account, "Huda K.")).toEqual({});
    expect(nameChange(account, "  Huda K.  ")).toEqual({});
    expect(nameChange(account, " Huda Kamal ")).toEqual({ name: "Huda Kamal" });
  });

  it("asks for a code only for a new address", () => {
    expect(isNewEmail(account, "huda@example.com")).toBe(false);
    expect(isNewEmail(account, " HUDA@example.com ")).toBe(false);
    expect(isNewEmail(account, "huda.k@example.com")).toBe(true);
  });
});
