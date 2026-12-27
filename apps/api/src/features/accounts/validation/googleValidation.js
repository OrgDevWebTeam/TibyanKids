import { z } from "zod";
import { registerSchema } from "./authValidation.js";
import { text } from "../../../shared/validationHelpers.js";

const credential = text("Google token").min(1, "Google token is required").max(4096);

// POST /auth/google
export const googleLoginSchema = z.object({ credential }).strict();

// POST /auth/google/register: the email comes from Google, and there is no password
export const googleRegisterSchema = registerSchema
  .omit({ email: true, password: true })
  .extend({ credential })
  .strict();
