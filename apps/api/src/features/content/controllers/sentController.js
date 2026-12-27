import Content from "../models/Content.js";
import { teamView, withStories } from "../services/contentHelpers.js";
import { familyOnly } from "../../tasks/services/contentLinking.js";
import { sentContentQuery } from "../validation/contentListValidation.js";

// In review (tibyan v2, "content admin" · In review, 434-166809): "Everything you sent to the
// Review admin · they approve or reject each item". Only what the signed-in person made and sent:
// what waits for a reviewer, what was approved (also once it is published), and what was rejected,
// with the reviewer's notes. docs/contracts/content-in-review.md

// Each tab, as a filter. Published content counts as approved only when a reviewer approved it.
const TABS = {
  in_review: { status: "in_review" },
  approved: {
    $or: [{ status: "approved" }, { status: "published", approvedAt: { $ne: null } }],
  },
  rejected: { status: "rejected" },
};
const ALL = { $or: [TABS.in_review, TABS.approved, TABS.rejected] };

const DAY = 24 * 60 * 60 * 1000;

/** GET /content/sent */
export async function listSent(req, res) {
  const { tab, type, domain, family, search, submittedWithinDays, page, limit } =
    sentContentQuery.parse(req.query);

  // What every tab shares: the person, the type and domain, the search and the days
  const shared = [{ createdBy: req.user._id }];
  if (type) shared.push({ type });
  if (domain) shared.push({ domain });
  if (family) shared.push(familyOnly(family === "true"));
  if (submittedWithinDays) {
    shared.push({ submittedAt: { $gte: new Date(Date.now() - submittedWithinDays * DAY) } });
  }
  // A title that has the words, or the code itself (CW-0124, any case)
  if (search) {
    const letters = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    shared.push({
      $or: [{ title: { $regex: letters, $options: "i" } }, { code: search.toUpperCase() }],
    });
  }
  const inTab = (name) => ({ $and: [...shared, name === "all" ? ALL : TABS[name]] });

  const filter = inTab(tab);
  const [found, total, inReview, approved, rejected] = await Promise.all([
    Content.find(filter)
      .sort({ submittedAt: -1, updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Content.countDocuments(filter),
    Content.countDocuments(inTab("in_review")),
    Content.countDocuments(inTab("approved")),
    Content.countDocuments(inTab("rejected")),
  ]);

  res.json({
    status: "success",
    total,
    page,
    pages: Math.ceil(total / limit),
    counts: { all: inReview + approved + rejected, in_review: inReview, approved, rejected },
    items: await withStories(await teamView(found)),
  });
}
