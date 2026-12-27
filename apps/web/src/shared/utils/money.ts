import { type Locale } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/format";

// Left-to-right inside Arabic text, so "9 $" and "−15%" keep the design's order.
const ltr = (text: string) => `⁦${text}⁩`;

/** An amount in US dollars, as the design writes it: "$24.00", and "24.00 $" in Arabic, on one line. */
export function formatMoney(locale: Locale, cents: number, decimals = true): string {
  const amount = formatNumber(locale, Math.abs(cents) / 100, {
    minimumFractionDigits: decimals || cents % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const sign = cents < 0 ? "−" : "";
  return locale === "ar" ? ltr(`${sign}${amount}\u00a0$`) : `${sign}$${amount}`;
}

/** A discount: "−15%". */
export function formatDiscount(locale: Locale, percent: number): string {
  const text = `−${formatNumber(locale, percent)}%`;
  return locale === "ar" ? ltr(text) : text;
}
