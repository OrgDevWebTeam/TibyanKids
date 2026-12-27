// The placement bank children are given, from the database (docs/contracts/placement-items.md). A
// release is the list of published versions at one moment; a new test is pinned to the latest one,
// and keeps it to the end. Releases are cached: each one never changes, and "the latest" is read
// again after a short time (CACHE_TTL_SECONDS) or at once after a publish or an archive here.
import PlacementBank from "../models/PlacementBank.js";
import PlacementItem from "../models/PlacementItem.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { placementBankCache } from "../../../shared/database/readCaches.js";
import { bankProblems } from "./bankHealth.js";
import { PLACEMENT, buildBank } from "./placementItems.js";
import { READING_PROMPT_CODE } from "./placementFile.js";

/**
 * The bank's parts from its versions, in the order given: the order of a release, which the test
 * keeps (the first reading word before the second).
 */
function bankParts(versions) {
  const of = (type) => versions.filter((version) => version.type === type);
  return {
    readingPrompts: of("reading_prompt").map(({ body }) => body),
    items: of("question").map(({ code, body }) => ({ code, ...body })),
    passages: of("passage").map(({ code, body }) => ({ code, ...body })),
  };
}

/** The versions of a release, in its order. */
export async function releaseVersions(release, session = null) {
  const found = await PlacementItem.find({ _id: { $in: release.items } })
    .session(session)
    .lean();
  const byId = new Map(found.map((version) => [String(version._id), version]));
  return release.items.map((id) => byId.get(String(id))).filter(Boolean);
}

async function loadRelease(release) {
  const { readingPrompts, items, passages } = bankParts(await releaseVersions(release));
  const bank = buildBank({
    id: release._id,
    number: release.number,
    readingPrompt: readingPrompts[0],
    items,
    passages,
  });
  // The same bank by its id, for the tests pinned to it
  placementBankCache.set(`id:${release._id}`, bank);
  return bank;
}

export const latestRelease = (session = null) =>
  PlacementBank.findOne().sort({ number: -1 }).session(session).lean();

/** The bank a new test is given: the latest release. With none yet, the seed is made first. */
export function currentBank() {
  return placementBankCache.getOrLoad("current", async () => {
    let release = await latestRelease();
    if (!release) {
      await seedPlacementBank();
      release = await latestRelease();
    }
    return loadRelease(release);
  });
}

/**
 * The bank a test was given. A test from before the bank moved to the database has none: it was drawn
 * from placement_items.json, which is release 1.
 */
export function bankOf(assessment) {
  const id = assessment.placementBank;
  return placementBankCache.getOrLoad(id ? `id:${id}` : "first", async () => {
    let release = id
      ? await PlacementBank.findById(id).lean()
      : await PlacementBank.findOne({ number: 1 }).lean();
    if (!release && !id) {
      await seedPlacementBank();
      release = await PlacementBank.findOne({ number: 1 }).lean();
    }
    if (!release) throw new Error(`Placement bank release ${id} not found`);
    return loadRelease(release);
  });
}

/** After a new release: new tests get it at once from this API instance. */
export const forgetBank = () => placementBankCache.clear();

/** The problems of a bank made of these versions (bankHealth.js). */
export const problemsOf = (versions) => bankProblems(bankParts(versions));

// --- The seed --------------------------------------------------------------------------------------

/** The seed's versions: placement_items.json, published, with the approval it was given. */
function seedVersions() {
  const { readingPrompt, items, passages, signOff } = PLACEMENT;
  const version = (type, code, body) => ({
    type,
    code,
    body,
    status: "published",
    publishedAt: new Date(),
    ...(signOff && { signOff }),
  });
  return [
    ...items.map(({ code, ...body }) => version("question", code, body)),
    ...passages.map(({ code, ...body }) => version("passage", code, body)),
    version("reading_prompt", READING_PROMPT_CODE, readingPrompt),
  ];
}

/**
 * Puts placement_items.json in the database as release 1, once. It does nothing when a release
 * exists. Safe when two API instances start at the same moment: everything is written in one
 * transaction, and release 1 can be made only once (its unique number), so one of them wins and
 * the other sees release 1.
 * Returns { created, number }.
 */
export async function seedPlacementBank() {
  await Promise.all([PlacementItem.init(), PlacementBank.init()]);
  const exists = async (session = null) => Boolean(await PlacementBank.exists({}).session(session));
  if (await exists()) return { created: false };

  try {
    return await inTransaction(async (session) => {
      // Again inside the transaction: a retry after a conflict finds the other instance's seed
      if (await exists(session)) return { created: false };
      const versions = await PlacementItem.insertMany(seedVersions(), { session });
      await PlacementBank.create(
        [
          {
            number: 1,
            items: versions.map(({ _id }) => _id),
            reason: "seed",
            seedVersion: PLACEMENT.version,
            ...(PLACEMENT.signOff && { signOff: PLACEMENT.signOff }),
          },
        ],
        { session },
      );
      return { created: true, number: 1 };
    });
  } catch (error) {
    // Another instance made it first
    if (error.code === 11000 && (await exists())) return { created: false };
    throw error;
  } finally {
    forgetBank();
  }
}
