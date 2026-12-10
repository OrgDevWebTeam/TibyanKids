import { z } from "zod";

// Deleting the family (BE-13): the parent's password, so an open session cannot delete it.
// Not trimmed: a password is compared exactly as typed.
export const deleteFamilySchema = z
  .object({
    password: z.string({ error: "Password is required" }).min(1, "Password is required"),
  })
  .strict();
