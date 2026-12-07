import { aiStatsQuerySchema, aiStatsSchema } from "@tibyan/contracts";

import { invalidInput } from "../middlewares/validate.js";

import { resolveDateRange, buildAiStats } from "../services/aiStatsService.js";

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

  // Ensure the response matches the shared AI statistics contract.
  const response = aiStatsSchema.parse(stats);

  res.set("Cache-Control", "no-store");

  return res.status(200).json(response);
}
