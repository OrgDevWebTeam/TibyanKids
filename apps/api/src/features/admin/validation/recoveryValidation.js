import { z } from "zod";
import { RECOVERY_REASONS, RECOVERY_SOURCES } from "../models/RecoveryCase.js";
import { email } from "../../accounts/validation/authValidation.js";

const id = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .toLowerCase();
const version = z.number().int().nonnegative();

export const recoveryQuery = z.strictObject({ userId: id });

export const openRecovery = z.strictObject({
  userId: id,
  flagId: id.optional(),
  source: z.enum(RECOVERY_SOURCES),
  reason: z.enum(RECOVERY_REASONS),
});

export const step = z.strictObject({ version });

// Every answer but the name is compared on the server and then dropped.
export const identityCheck = z.union([
  z.strictObject({ version, check: z.literal("name"), matched: z.boolean() }),
  z.strictObject({ version, check: z.literal("email"), email }),
  z.strictObject({
    version,
    check: z.literal("child"),
    childName: z.string().trim().min(1).max(80),
    dateOfBirth: z.iso.date(),
  }),
  z.strictObject({
    version,
    check: z.literal("children"),
    count: z.coerce.number().int().min(0).max(50),
  }),
  // One receipt with its date, or the last digits of a card the account paid with
  z.strictObject({
    version,
    check: z.literal("payment"),
    receiptNumber: z.string().trim().toUpperCase().min(1).max(30),
    paidOn: z.iso.date(),
  }),
  z.strictObject({
    version,
    check: z.literal("payment"),
    cardDigits: z.string().regex(/^\d{4}$/),
  }),
]);

export const proposedEmail = z.strictObject({ version, email });

export const confirmRecovery = z.strictObject({
  version,
  userId: id,
  email,
  note: z.string().trim().min(1).max(2000).optional(),
  password: z.string().min(1).max(72),
});
