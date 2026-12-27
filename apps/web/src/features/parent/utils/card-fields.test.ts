import { describe, expect, it } from "vitest";
import { cardEnds, isExpired, wrongFields } from "./card-fields";

const empty = { isEmpty: true, isValid: false };
const good = { isEmpty: false, isValid: true };
const bad = { isEmpty: false, isValid: false };

describe("the card fields", () => {
  it("needs the number, the date and the code, and the name only to be a name", () => {
    const fields = {
      cardNumberField: empty,
      cardExpiryField: good,
      cardCvvField: bad,
      cardNameField: empty,
    };
    expect(wrongFields({ fields })).toEqual(["number", "cvv"]);
    const named = { ...fields, cardNumberField: good, cardCvvField: good, cardNameField: bad };
    expect(wrongFields({ fields: named })).toEqual(["name"]);
  });

  it("keeps a card until the end of its last month", () => {
    expect(isExpired("2026-12", new Date(2026, 11, 31, 23))).toBe(false);
    expect(isExpired("2026-12", new Date(2027, 0, 1))).toBe(true);
    expect(isExpired(null)).toBe(false);
    expect(cardEnds("2030-02")).toBe("02/30");
  });
});
