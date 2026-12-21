import { describe, expect, it } from "vitest";
import { formatAmount, methodLabel, readFilters, writeFilters } from "./subscriptions";

const plain = (text: string) => text.replace(/[⁦⁩]/g, "");

describe("subscriptions", () => {
  it("writes an amount in its own currency, with decimals only when needed", () => {
    expect(formatAmount("en", 1900, "USD")).toBe("$19");
    expect(formatAmount("en", 17150, "USD")).toBe("$171.50");
    expect(formatAmount("en", 0, "USD")).toBe("$0");
    expect(formatAmount("en", -700, "USD")).toBe("−$7");
    expect(plain(formatAmount("ar", 1900, "USD"))).toBe("19 $");
    // 1 dinar is 1,000 fils
    expect(plain(formatAmount("en", 12000, "JOD"))).toBe("12 JOD");
    expect(plain(formatAmount("en", 1250, "JOD"))).toBe("1.250 JOD");
    expect(plain(formatAmount("en", 500, "JPY"))).toBe("500 JPY");
  });

  it("shows the card inside a wallet, and any other label as it is", () => {
    expect(methodLabel("Google Pay (Visa •••• 1234)")).toBe("Visa •••• 1234");
    expect(methodLabel("Mastercard •••• 4444")).toBe("Mastercard •••• 4444");
    expect(methodLabel("sa•••@example.com")).toBe("sa•••@example.com");
  });

  it("keeps only the type and page in the address", () => {
    expect(readFilters("?type=family&page=3")).toEqual({ type: "family", page: 3 });
    for (const bad of ["", "?type=pro&page=0", "?page=-1", "?page=1.5", "?page=x&type="])
      expect(readFilters(bad)).toEqual({ type: "", page: 1 });
    expect(writeFilters({ type: "", page: 1 })).toBe("");
    expect(writeFilters({ type: "custom", page: 2 })).toBe("?type=custom&page=2");
  });
});
