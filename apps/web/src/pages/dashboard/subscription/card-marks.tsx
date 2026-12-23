import { CreditCardIcon } from "@/features/dashboard/dashboard-icons";
import { type PaymentMethod } from "@/features/subscription/subscription-api";
import { PayPalMark } from "./paypal-mark";

// The marks of the cards, on white tiles like PayPal's. Their names are said in text
// beside them.

const TILE =
  "grid h-8 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-[#fff]";

const WORDS = { visa: "VISA", amex: "AMEX", discover: "DISCOVER" };
const wordmark = {
  textAnchor: "middle",
  fontFamily: "Arial, Helvetica, sans-serif",
  fontWeight: 900,
} as const;

const MARKS = {
  VISA: (
    <svg viewBox="0 0 48 16" className="h-3.5 w-10">
      <text x="24" y="14" fontSize="17" fontStyle="italic" fill="#1434cb" {...wordmark}>
        {WORDS.visa}
      </text>
    </svg>
  ),
  MASTERCARD: (
    <svg viewBox="0 0 32 20" className="h-5 w-8">
      <circle cx="11" cy="10" r="9" fill="#eb001b" />
      <circle cx="21" cy="10" r="9" fill="#f79e1b" />
      <path d="M16 2.5a9 9 0 0 1 0 15 9 9 0 0 1 0-15z" fill="#ff5f00" />
    </svg>
  ),
  AMEX: (
    <svg viewBox="0 0 48 32" className="size-full">
      <rect width="48" height="32" fill="#006fcf" />
      <text x="24" y="20.5" fontSize="13" fill="#fff" {...wordmark}>
        {WORDS.amex}
      </text>
    </svg>
  ),
  DISCOVER: (
    <svg viewBox="0 0 48 32" className="size-full">
      <path d="M48 16v16H20c12-3 22-8 28-16z" fill="#ff6000" />
      <text x="24" y="17" fontSize="8" fill="#231f20" {...wordmark}>
        {WORDS.discover}
      </text>
    </svg>
  ),
};

/** One card's mark, or a plain card for a brand we have none of. */
export function BrandMark({ brand }: { brand: string | null }) {
  return (
    <span aria-hidden="true" className={TILE}>
      {MARKS[brand as keyof typeof MARKS] ?? <CreditCardIcon className="size-5 text-[#5e5880]" />}
    </span>
  );
}

/** The cards a parent can pay with. */
export function CardMarks() {
  return (
    <span className="flex shrink-0 gap-1.5">
      {Object.keys(MARKS).map((brand) => (
        <BrandMark key={brand} brand={brand} />
      ))}
    </span>
  );
}

/** A saved method's own mark. */
export function MethodMark({ method }: { method: PaymentMethod }) {
  if (method.provider === "paypal") return <PayPalMark />;
  return <BrandMark brand={method.brand} />;
}
