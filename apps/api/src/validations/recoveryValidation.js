import { z } from "zod";
import { RECOVERY_REASONS, RECOVERY_SOURCES } from "../Models/RecoveryCase.js";
import { email } from "./authValidation.js";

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

// The child and phone answers are compared on the server and then dropped.
export const identityCheck = z.discriminatedUnion("check", [
  z.strictObject({ version, check: z.literal("name"), matched: z.boolean() }),
  z.strictObject({
    version,
    check: z.literal("child"),
    firstName: z.string().trim().min(1).max(80),
    dateOfBirth: z.iso.date(),
  }),
  z.strictObject({
    version,
    check: z.literal("phone"),
    lastDigits: z.string().regex(/^\d{2}$/),
  }),
  z.strictObject({ version, check: z.literal("school") }),
]);

export const smsCode = z.strictObject({ version, code: z.string().regex(/^\d{4}$/) });
export const emailCode = z.strictObject({ version, code: z.string().regex(/^\d{6}$/) });
export const proposedEmail = z.strictObject({ version, email });

export const confirmRecovery = z.strictObject({
  version,
  userId: id,
  email,
  note: z.string().trim().min(1).max(2000).optional(),
  password: z.string().min(1).max(72),
});
