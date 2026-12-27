import { aiStatsQuerySchema, aiStatsSchema } from "@tibyan/contracts";

import { invalidInput } from "../../../shared/middleware/validate.js";

import { buildAiStats } from "../services/aiStatsService.js";
import { resolveDateRange } from "../services/aiStatsDays.js";

// Return aggregated AI statistics for platform administrators.
export async function getAiStats(req, res) {
  const query = aiStatsQuerySchema.safeParse(req.query);

  if (!query.success) {
    return invalidInput(res, query.error.issues);
  }

  const range = resolveDateRange(query.data);

  if (range.issues) {
    return invalidInput(res, range.issues);
  }

  const stats = await buildAiStats(range);

  // Validate the server-generated response.
  const response = aiStatsSchema.safeParse(stats);

  if (!response.success) {
    console.error("AI statistics response validation failed:", response.error.issues);

    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }

  res.set("Cache-Control", "no-store");

  return res.status(200).json(response.data);
}
