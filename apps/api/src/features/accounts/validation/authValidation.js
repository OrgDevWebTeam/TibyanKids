import { z } from "zod";
import { USER_NAME_MAX_LENGTH } from "../../../shared/constants.js";
import { countryCode, text } from "../../../shared/validationHelpers.js";

export const email = text("Email")
  .trim()
  .toLowerCase()
  .email("Email is not valid")
  .max(254, "Email is too long");

// The rules of a password someone chooses, at sign-up and when they change it
const newPassword = (label) =>
  text(label)
    .min(6, `${label} must be at least 6 characters`)
    .max(72, `${label} must be at most 72 characters`)
    // \p{Lu} is a capital letter in any alphabet. A special character is anything that is not a
    // letter, an accent mark, a number or a space.
    .regex(/\p{Lu}/u, `${label} must contain at least one capital letter`)
    .regex(/[^\p{L}\p{M}\p{N}\s]/u, `${label} must contain at least one special character`);

export const userName = text("Name")
  .trim()
  .min(1, "Name is required")
  .max(USER_NAME_MAX_LENGTH, `Name must be at most ${USER_NAME_MAX_LENGTH} characters`);

export const registerSchema = z.object({
  name: userName,
  email,
  password: newPassword("Password"),
  country: countryCode("Country").optional(),
  policyVersion: text("Policy version")
    .trim()
    .min(1, "You must accept the policies")
    .max(50, "Policy version is too long"),
  // The parent's consent to their children's data and voice recordings, ticked on the sign-up form
  childConsent: z.literal(true).optional(),
});

// The first admin of a new server (scripts/create-first-admin.js)
export const firstAdminSchema = z.strictObject({
  name: userName,
  email,
  password: newPassword("Password").min(12, "Password must be at least 12 characters"),
});

export const loginSchema = z.object({
  email: text("Email").trim().toLowerCase().email("Email is not valid"),
  password: text("Password").min(1, "Password is required").max(72),
});

// An admin's second step (docs/contracts/admin-two-step.md)
const challenge = z.string().regex(/^[a-f\d]{64}$/, "Log in again");
const adminCode = z
  .string({ error: "Code is required" })
  .regex(/^\d{6}$/, "The code must be 6 digits");
export const loginCodeSchema = z.strictObject({ challenge, code: adminCode });
export const loginResendSchema = z.strictObject({ challenge });
export const confirmTwoStepSchema = z.strictObject({ code: adminCode });

export const verifyEmailCodeSchema = z
  .object({
    code: z.string({ error: "Code is required" }).regex(/^\d{4}$/, "The code must be 4 digits"),
  })
  .strict();

export const changeEmailSchema = z.object({ email }).strict();

// PATCH /auth/password. The current password is compared exactly as typed, so it only has to be there.
export const changePasswordSchema = z
  .object({
    currentPassword: text("Current password").min(1, "Current password is required").max(72),
    newPassword: newPassword("New password"),
  })
  .strict()
  .refine((body) => body.currentPassword !== body.newPassword, {
    message: "The new password must be different from the current one",
    path: ["newPassword"],
  });

// POST /auth/forgot-password
export const forgotPasswordSchema = z.object({ email }).strict();

// POST /auth/reset-password
export const resetPasswordSchema = z
  .object({
    email,
    code: text("Code").regex(/^\d{6}$/, "The code must be 6 digits"),
    newPassword: newPassword("New password"),
  })
  .strict();

// POST /auth/child-login
export const childLoginSchema = z
  .object({ code: text("Code").regex(/^[\w-]{43}$/, "This code is not valid") })
  .strict();
