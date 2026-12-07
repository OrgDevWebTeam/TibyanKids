// GET /api/v1/admin/ai-stats (AI-06): the AI statistics of the admin page, platform admin only
// (adminRoutes). Numbers only, so reading them writes no audit event. Not cached on the server (admin
// data never is, docs/caching-and-rate-limits.md), and noStore keeps browsers from keeping a copy.
import { aiStatsQuerySchema } from "@tibyan/contracts";
import { computeAiStats, statsWindow } from "../admin/aiStats.js";
import { invalidInput } from "../middlewares/validate.js";

export async function getAiStats(req, res) {
  const query = aiStatsQuerySchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const window = statsWindow(query.data);
  if (window.problem) return invalidInput(res, [{ path: ["from"], message: window.problem }]);

  res.json(await computeAiStats(window));
}
