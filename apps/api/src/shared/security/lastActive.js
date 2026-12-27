// When a person last used their account, for the platform admin's Users page and the dashboard's
// active users (docs/contracts/admin-users.md). Only the latest time is kept, never what they did.
// It also notes the country and time zone of the last day, which can raise a support flag
// (accountPlaces.js).
import User from "../../features/accounts/models/User.js";
import { raiseSharedLoginFlag } from "../../features/children/services/supportFlags.js";
import { PLACES_KEPT_MS, isElsewhere, samePlace } from "./accountPlaces.js";

// How precisely it is kept, so that most requests write nothing
export const LAST_ACTIVE_STEP_MS = 5 * 60 * 1000;
const MAX_PLACES = 10;

/** Whether enough time passed to write it again. */
const isNew = (at, now) => !at || now - at >= LAST_ACTIVE_STEP_MS;

/** Notes that the account was used. A failure is only logged: it must never stop the request. */
export async function noteActive(user, place, now = new Date()) {
  const known = Boolean(place?.country || place?.timeZone);
  const before = known && user.recentPlaces?.find((other) => samePlace(other, place));
  const newPlace = known && isNew(before?.at, now);
  if (!isNew(user.lastActiveAt, now) && !newPlace) return;
  try {
    if (!known) {
      await User.updateOne(
        { _id: user._id },
        { $max: { lastActiveAt: now } },
        // Not a change of the account
        { timestamps: false },
      );
      return;
    }
    const here = { country: place.country ?? null, timeZone: place.timeZone ?? null, at: now };
    // In one step, so two people at the same moment both end up in the list
    const { recentPlaces } = await User.findOneAndUpdate(
      { _id: user._id },
      [
        {
          $set: {
            lastActiveAt: { $max: ["$lastActiveAt", now] },
            recentPlaces: {
              $slice: [
                {
                  $concatArrays: [
                    {
                      $filter: {
                        input: { $ifNull: ["$recentPlaces", []] },
                        as: "place",
                        cond: {
                          $and: [
                            { $gt: ["$$place.at", new Date(now.getTime() - PLACES_KEPT_MS)] },
                            {
                              $not: [
                                {
                                  $and: [
                                    { $eq: ["$$place.country", { $literal: here.country }] },
                                    { $eq: ["$$place.timeZone", { $literal: here.timeZone }] },
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                      },
                    },
                    [{ $literal: here }],
                  ],
                },
                -MAX_PLACES,
              ],
            },
          },
        },
      ],
      { timestamps: false, updatePipeline: true, returnDocument: "after" },
    )
      .select("recentPlaces")
      .lean();
    const other = recentPlaces.findLast((each) => isElsewhere(each, here, now));
    if (other) await raiseSharedLoginFlag(user._id, [other, here], now);
  } catch (error) {
    console.error("Failed to note the last activity:", error.message);
  }
}
