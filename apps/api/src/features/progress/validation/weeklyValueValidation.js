import { z } from "zod";
import { objectId } from "../../../shared/validationHelpers.js";

export const weeklyValueSchema = z
  .object({
    week: z.iso.date(),

    name: z
      .object({
        ar: z.string().trim().min(1).max(100),
        en: z.string().trim().min(1).max(100),
      })
      .strict(),

    description: z
      .object({
        ar: z.string().trim().min(1).max(500),
        en: z.string().trim().min(1).max(500),
      })
      .strict()
      .optional(),

    taskIds: z
      .array(objectId("Task id"))
      .min(1)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length, "Duplicate tasks are not allowed"),
  })
  .strict();

export const weeklyValueQuery = z
  .object({
    week: z.iso.date(),
  })
  .strict();
