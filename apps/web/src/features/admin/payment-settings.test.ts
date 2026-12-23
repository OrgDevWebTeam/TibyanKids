import { describe, expect, it } from "vitest";
import { movesAccount, problemsOf, webhookUrl, type PaymentAccount } from "./payment-settings";

const id = "A".repeat(40);
const saved: PaymentAccount = {
  version: 1,
  mode: "live",
  modes: ["off", "live"],
  clientId: id,
  hasSecret: true,
  hasWebhook: true,
  cards: false,
  savedMethods: 2,
};
const company = { name: "", registrationNumber: "", taxNumber: "", address: "", email: "" };
const draft = {
  mode: "live",
  clientId: id,
  clientSecret: "",
  cards: false,
  company,
  bankAdded: false,
} as const;

describe("the payment account", () => {
  it("tells PayPal the API's own address, and none it cannot reach", () => {
    const path = "/api/v1/webhooks/paypal";
    expect(webhookUrl("https://api.example.com/", "https://example.com")).toBe(
      "https://api.example.com" + path,
    );
    expect(webhookUrl("", "https://example.com")).toBe("https://example.com" + path);
    expect(webhookUrl("", "http://localhost:3000")).toBeNull();
  });

  it("keeps the saved secret only for the saved client id", () => {
    expect(problemsOf(saved, draft)).toEqual({});
    expect(problemsOf(saved, { ...draft, clientId: "B".repeat(40) })).toEqual({
      clientSecret: "missing",
    });
    expect(problemsOf(saved, { ...draft, clientId: "", clientSecret: "short" })).toEqual({
      clientId: "missing",
      clientSecret: "shape",
    });
    expect(
      problemsOf({ ...saved, clientId: null }, { ...draft, mode: "off", clientId: "" }),
    ).toEqual({});
  });

  it("knows when saved cards stop working", () => {
    expect(movesAccount(saved, draft)).toBe(false);
    expect(movesAccount(saved, { ...draft, clientId: "B".repeat(40) })).toBe(true);
    expect(movesAccount({ ...saved, mode: "off" }, draft)).toBe(false);
    expect(movesAccount({ ...saved, mode: "mock" }, draft)).toBe(true);
    expect(movesAccount(saved, { ...draft, mode: "off" })).toBe(false);
  });
});
