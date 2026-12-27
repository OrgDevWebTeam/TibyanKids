import { describe, expect, it } from "vitest";
import { isPayPalPage } from "./paypal-visit";
import { problemOf } from "@/features/parent/hooks/use-purchase";

describe("isPayPalPage", () => {
  const origin = "http://localhost:3000";

  it("accepts PayPal's own pages and this app", () => {
    for (const address of [
      "https://www.paypal.com/agreements/approve?approval_session_id=1",
      "https://www.sandbox.paypal.com/agreements/approve",
      `${origin}/en/dashboard/subscription/paypal`,
    ]) {
      expect(isPayPalPage(address, origin)).toBe(true);
    }
  });

  it("refuses any other address", () => {
    for (const address of [
      "http://www.paypal.com/approve",
      "https://paypal.com.example.com/approve",
      "https://notpaypal.com/approve",
      "javascript:alert(1)",
      "/approve",
    ]) {
      expect(isPayPalPage(address, origin)).toBe(false);
    }
  });
});

describe("problemOf", () => {
  it("never calls a lost answer a declined payment", () => {
    expect(problemOf({ kind: "network" })).toBe("lost");
    expect(problemOf({ kind: "server", status: 502 })).toBe("lost");
    expect(problemOf({ kind: "server", status: 503, code: "payments_off" })).toBe("off");
    expect(problemOf({ kind: "conflict", code: "price_changed" })).toBe("changed");
    expect(problemOf({ kind: "conflict", code: "payment_pending" })).toBe("pending");
  });
});
