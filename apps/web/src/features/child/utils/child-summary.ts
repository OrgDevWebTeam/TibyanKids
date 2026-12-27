import { type ChildDetails, getChildDetails } from "@/shared/api/children-api";
import { type Rewards, getRewards } from "@/shared/api/rewards-api";

/**
 * What the Child World's bars show about the child besides the name: the picture, and the level, XP
 * and streak. The age band chooses the Space home. Each part is missing when the API did not answer:
 * the screens open without it.
 */
export type ChildSummary = {
  details?: Pick<
    ChildDetails,
    "id" | "status" | "hasPhoto" | "avatarId" | "ageBand" | "pet" | "level"
  >;
  rewards?: Rewards;
};

/** Reads the child's details and points together. */
export async function loadChildSummary(token: string, childId: string): Promise<ChildSummary> {
  const [details, rewards] = await Promise.all([
    getChildDetails(token, childId),
    getRewards(token, childId),
  ]);
  return {
    ...(details.ok ? { details: details.data } : {}),
    ...(rewards.ok ? { rewards: rewards.data } : {}),
  };
}
