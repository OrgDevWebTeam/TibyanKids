import { type ReactNode } from "react";
import { CreditCardIcon } from "@/features/dashboard/dashboard-icons";
import { type PaymentMethod, type Wallet } from "@/features/subscription/subscription-api";
import { PayPalMark } from "./paypal-mark";

// The marks of the cards and wallets, on white tiles like PayPal's. Their names are said in text
// beside them.

const TILE =
  "grid h-8 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-[#fff]";

const WORDS = { visa: "VISA", amex: "AMEX", discover: "DISCOVER", pay: "Pay" };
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

const LOGOS: Record<Wallet, ReactNode> = {
  google_pay: (
    <svg viewBox="0 0 48 48" className="size-[1em]">
      <path
        fill="#ffc107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#ff3d00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4caf50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976d2"
        d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  ),
  apple_pay: (
    <svg viewBox="0 0 24 24" className="size-[1em]">
      <path
        fill="#000"
        d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
      />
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

export function WalletMark({ wallet, large }: { wallet: Wallet; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      dir="ltr"
      className={`inline-flex shrink-0 items-center justify-center gap-0.5 border border-line bg-[#fff] leading-none font-semibold text-[#1f1f1f] ${
        large ? "h-11 w-20 rounded-xl text-xl" : "h-8 w-12 rounded-lg text-[13px]"
      }`}
    >
      {LOGOS[wallet]}
      {WORDS.pay}
    </span>
  );
}

/** A saved method's own mark. */
export function MethodMark({ method }: { method: PaymentMethod }) {
  if (method.provider === "paypal") return <PayPalMark />;
  if (method.provider === "card") return <BrandMark brand={method.brand} />;
  return <WalletMark wallet={method.provider} />;
}
