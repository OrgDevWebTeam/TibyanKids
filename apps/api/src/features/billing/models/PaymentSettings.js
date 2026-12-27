import mongoose from "mongoose";

export const PAYMENT_SETTINGS_ID = "payments";

// The PayPal account a platform admin entered. Until then the PAYPAL_ variables of the server count.
export default mongoose.model(
  "PaymentSettings",
  new mongoose.Schema(
    {
      _id: { type: String, default: PAYMENT_SETTINGS_ID },
      version: { type: Number, required: true },
      mode: { type: String, enum: ["off", "mock", "sandbox", "live"], required: true },
      clientId: { type: String, default: null },
      // Encrypted (src/features/billing/services/paymentAccount.js), and only read there
      secret: { type: String, default: null, select: false },
      webhookId: { type: String, default: null },
      cards: { type: Boolean, default: false },
      // Who sells the plans, as it is on the receipts
      company: {
        type: new mongoose.Schema(
          {
            name: { type: String, default: null },
            registrationNumber: { type: String, default: null },
            taxNumber: { type: String, default: null },
            address: { type: String, default: null },
            email: { type: String, default: null },
          },
          { _id: false },
        ),
        default: null,
      },
      // An admin said that the bank account is in PayPal. Its number is never kept here
      bankAdded: { type: Boolean, default: false },
    },
    { timestamps: true },
  ),
);
