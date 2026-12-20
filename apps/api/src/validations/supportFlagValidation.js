import { z } from "zod";
import { priorities, statuses, resolutionOutcomes } from "../Models/SupportFlag.js";
const id = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .toLowerCase();
const text = (max) => z.string().trim().min(1).max(max);
const priority = z.enum(priorities);
const owner = id.nullable();
const version = z.number().int().nonnegative();
export const flagQuery = z
  .object({
    search: z.string().trim().max(100).optional(),
    priority: priority.optional(),
    owner: z.union([id, z.literal("unassigned")]).optional(),
    status: z.enum(statuses).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(8),
  })
  .strict();
export const createFlags = z
  .object({
    targetType: z.enum(["User", "Child"]),
    targetIds: z
      .array(id)
      .min(1)
      .max(8)
      .refine((ids) => new Set(ids).size === ids.length),
    reason: text(160),
    description: text(2000),
    priority,
    owner: owner.default(null),
  })
  .strict()
  .refine((b) => b.targetType === "User" || b.targetIds.length === 1);
export const manageFlag = z
  .object({
    version,
    owner: owner.optional(),
    priority: priority.optional(),
    status: z.literal("in_progress").optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 1);
export const addNote = z.object({ version, text: text(2000) }).strict();
export const resolveFlag = z
  .object({ version, outcome: z.enum(resolutionOutcomes), note: text(2000) })
  .strict();
