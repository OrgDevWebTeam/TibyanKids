// PayPal's own card fields, drawn by PayPal inside our page: each one is PayPal's frame, so a card
// number never reaches this app or its server. https://developer.paypal.com/sdk/js/v5/reference/

export const CARD_FIELDS = ["number", "expiry", "cvv", "name"] as const;
export type CardFieldName = (typeof CARD_FIELDS)[number];

type FieldState = { isEmpty: boolean; isValid: boolean };
type CardState = {
  fields: Record<
    "cardNumberField" | "cardExpiryField" | "cardCvvField" | "cardNameField",
    FieldState
  >;
};
type CardField = {
  render: (container: HTMLElement) => Promise<void> | void;
  focus: () => void;
  close?: () => Promise<void> | void;
};
type FieldOptions = { placeholder?: string };

type CardFieldsOptions = {
  createVaultSetupToken: () => Promise<string>;
  onApprove: (data: { vaultSetupToken: string }) => void;
  onError: (error: unknown) => void;
  onCancel?: () => void;
  inputEvents?: { onChange?: (state: CardState) => void };
  style?: Record<string, Record<string, string>>;
};
type CardFields = {
  isEligible: () => boolean;
  getState: () => Promise<CardState>;
  submit: () => Promise<void>;
  NumberField: (options?: FieldOptions) => CardField;
  ExpiryField: (options?: FieldOptions) => CardField;
  CVVField: (options?: FieldOptions) => CardField;
  NameField: (options?: FieldOptions) => CardField;
};
type PayPalSdk = { CardFields: (options: CardFieldsOptions) => CardFields };

declare global {
  interface Window {
    paypal?: PayPalSdk;
  }
}

let loading: Promise<PayPalSdk> | undefined;

/** PayPal's script, once. It is only asked for when a parent wants to pay with a card. */
export function loadPayPal(clientId: string): Promise<PayPalSdk> {
  loading ??= new Promise<PayPalSdk>((resolve, reject) => {
    const script = document.createElement("script");
    const search = new URLSearchParams({
      "client-id": clientId,
      components: "card-fields",
      currency: "USD",
    });
    script.src = `https://www.paypal.com/sdk/js?${search}`;
    script.onload = () =>
      window.paypal ? resolve(window.paypal) : reject(new Error("PayPal's script is empty"));
    script.onerror = () => {
      script.remove();
      reject(new Error("PayPal's script did not load"));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    // The next try asks again
    loading = undefined;
    throw error;
  });
  return loading;
}

/** Which fields still need the parent. The name is optional, as PayPal's is. */
export function wrongFields({ fields }: CardState): CardFieldName[] {
  const wrong: CardFieldName[] = [];
  if (!fields.cardNumberField.isValid) wrong.push("number");
  if (!fields.cardExpiryField.isValid) wrong.push("expiry");
  if (!fields.cardCvvField.isValid) wrong.push("cvv");
  if (!fields.cardNameField.isEmpty && !fields.cardNameField.isValid) wrong.push("name");
  return wrong;
}

/** A card's last month ("2030-12") is over. */
export function isExpired(expiry: string | null | undefined, now = new Date()): boolean {
  if (!expiry) return false;
  const [year = 0, month = 1] = expiry.split("-").map(Number);
  return now >= new Date(year, month, 1);
}

/** "2030-12" as cards write it: "12/30". */
export const cardEnds = (expiry: string) => `${expiry.slice(5)}/${expiry.slice(2, 4)}`;
