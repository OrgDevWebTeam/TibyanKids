import { describe, expect, it } from "vitest";
import { DECLINED_CARD, GOOD_CARD, checkCard, formatExpiry, formatNumber } from "./test-card";

const NOW = new Date(2026, 11, 19);
const card = { number: GOOD_CARD, expiry: "12 / 30", cvv: "123", name: "" };

describe("the pretend card", () => {
  it("writes the number and the date as a card does", () => {
    expect(formatNumber("4111111111111111999")).toBe(GOOD_CARD);
    expect(formatNumber("378282246310005")).toBe("3782 822463 10005");
    expect(formatNumber("41 11a1")).toBe("4111 1");
    expect(formatExpiry("1230")).toBe("12 / 30");
    expect(formatExpiry("5")).toBe("05");
    expect(formatExpiry("12 / ")).toBe("12");
  });

  it("gives the API the brand, the last digits and the month, never the number", () => {
    expect(checkCard(card, NOW)).toEqual({
      card: { brand: "VISA", last_digits: "1111", expiry: "2030-12" },
    });
    expect(checkCard({ ...card, number: DECLINED_CARD }, NOW)).toHaveProperty(
      "card.last_digits",
      "0002",
    );
    const amex = { ...card, number: "3782 822463 10005", cvv: "1234" };
    expect(checkCard(amex, NOW)).toHaveProperty("card.brand", "AMEX");
  });

  it("says which fields are wrong", () => {
    const wrong = (changes: object) => checkCard({ ...card, ...changes }, NOW);
    expect(wrong({ number: "4111 1111 1111 1112" })).toEqual({ wrong: ["number"] });
    expect(wrong({ expiry: "11 / 26" })).toEqual({ wrong: ["expiry"] });
    expect(wrong({ expiry: "12 / 26" })).toHaveProperty("card");
    expect(wrong({ expiry: "13 / 30" })).toEqual({ wrong: ["expiry"] });
    expect(wrong({ number: "", expiry: "", cvv: "" })).toEqual({
      wrong: ["number", "expiry", "cvv"],
    });
  });
});
