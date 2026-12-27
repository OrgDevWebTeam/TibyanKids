import { type CardFieldName } from "./card-fields";
import { type TestCard } from "@/shared/api/subscription-api";

// The form for a pretend card, when the API has pretend payments. What is typed stays in the
// browser: the API only gets the brand, the last four digits and the last month.

export type CardValues = Record<CardFieldName, string>;

export const EMPTY_CARD: CardValues = { number: "", expiry: "", cvv: "", name: "" };
/** Always paid. The one ending in 0002 is always declined. */
export const GOOD_CARD = "4111 1111 1111 1111";
export const DECLINED_CARD = "4000 0000 0000 0002";

/** Only the digits of a text. */
const digitsOf = (text: string) => text.replace(/\D/g, "");

const BRANDS: readonly { brand: TestCard["brand"]; starts: RegExp; length: number }[] = [
  { brand: "VISA", starts: /^4/, length: 16 },
  { brand: "MASTERCARD", starts: /^(5[1-5]|2[2-7])/, length: 16 },
  { brand: "AMEX", starts: /^3[47]/, length: 15 },
  { brand: "DISCOVER", starts: /^6(011|4[4-9]|5)/, length: 16 },
];
/** The card's brand and its rules. */
const kindOf = (number: string) => BRANDS.find(({ starts }) => starts.test(digitsOf(number)));

/** The card's brand. */
export const brandOf = (number: string) => kindOf(number)?.brand;

/** "4111111111111111" as a card shows it; American Express in 4, 6 and 5. */
export function formatNumber(text: string): string {
  const digits = digitsOf(text).slice(0, kindOf(text)?.length ?? 16);
  if (brandOf(digits) === "AMEX") {
    return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10)].filter(Boolean).join(" ");
  }
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** "1230" as "12 / 30". A first digit over 1 can only be a whole month. */
export function formatExpiry(text: string): string {
  let digits = digitsOf(text).slice(0, 4);
  if (/^[2-9]/.test(digits)) digits = `0${digits}`.slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)} / ${digits.slice(2)}` : digits;
}

/** The check digit every card number ends with (Luhn). */
function hasCheckDigit(digits: string): boolean {
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 === 1 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

/** The card as the API gets it, or the fields that are wrong. */
export function checkCard(
  values: CardValues,
  now = new Date(),
): { card: TestCard } | { wrong: CardFieldName[] } {
  const digits = digitsOf(values.number);
  const kind = kindOf(digits);
  const wrong: CardFieldName[] = [];
  if (digits.length !== kind?.length || !hasCheckDigit(digits)) wrong.push("number");

  const [month = 0, year = 0] = values.expiry.split("/").map((part) => Number(part.trim()));
  const full = 2000 + year;
  const isMonth = digitsOf(values.expiry).length === 4 && month >= 1 && month <= 12;
  if (!isMonth || now >= new Date(full, month, 1)) wrong.push("expiry");

  if (!new RegExp(`^\\d{${kind?.brand === "AMEX" ? 4 : 3}}$`).test(values.cvv)) wrong.push("cvv");

  if (!kind || wrong.length > 0) return { wrong };
  return {
    card: {
      brand: kind.brand,
      last_digits: digits.slice(-4),
      expiry: `${full}-${String(month).padStart(2, "0")}`,
    },
  };
}
