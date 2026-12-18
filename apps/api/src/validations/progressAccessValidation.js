import { z } from "zod";

// POST /teacher/children/:childId/access. The audit log keeps at most 200 characters.
export const progressAccessSchema = z.strictObject({ reason: z.string().trim().min(1).max(200) });
