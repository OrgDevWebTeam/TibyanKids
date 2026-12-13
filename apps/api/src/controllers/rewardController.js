import AppError from "../utils/AppError.js";
import { findMyChild } from "../utils/findMyChild.js";
import { getRewards } from "../rewards/rewardService.js";

/** GET /children/:id/rewards: the child's XP, level and streak (docs/contracts/rewards.md). */
export async function getChildRewards(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  res.status(200).json({ status: "success", rewards: await getRewards(child) });
}
