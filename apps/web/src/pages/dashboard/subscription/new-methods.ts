import { type Wallet } from "@/features/subscription/subscription-api";

/** The choices that are not saved yet. Every other choice is a saved method's id. */
export const NEW_CARD = "card";
export const NEW_PAYPAL = "paypal";

const WALLETS: readonly Wallet[] = ["google_pay", "apple_pay"];
/** The wallet that is chosen, if one is. */
export const walletOf = (picked: string | undefined) => WALLETS.find((item) => item === picked);
