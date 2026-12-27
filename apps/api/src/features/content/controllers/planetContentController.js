// The content admin's Planets Content: what each planet has, in the order children get it, and
// changing that order. The Arabic planet's is in arabicOrderController.js.
import AppError from "../../../shared/AppError.js";
import Content from "../models/Content.js";
import PlanetOrder, { ORDERED_PLANETS, TASKS } from "../models/PlanetOrder.js";
import { arrange, orderOf } from "../services/planetOrder.js";
import { playable, root } from "../services/planetCatalog.js";
import { bandsOf, levelsOf } from "../../tasks/services/contentLinking.js";
import { AYAT } from "../../quran/services/referenceAyat.js";
import { recordAudit } from "../../../shared/security/audit.js";

// Each planet's published content, and its order before anyone changed it (as children get it)
const WRITTEN = {
  faith: [{ type: "lesson", domain: "faith" }, 1],
  character: [{ type: "lesson", domain: "character" }, 1],
  story: [{ type: "story" }, -1],
};

/** The planet's items in order: `id` is what an order is saved with. */
async function itemsOf(planet) {
  const order = await orderOf(planet);
  if (planet === "quran") {
    return arrange([...new Set(AYAT.map(({ surah }) => surah))], order, String).map((surah) => {
      const ayat = AYAT.filter((ayah) => ayah.surah === surah);
      const { surahNameAr: ar, surahNameEn: en } = ayat[0];
      return {
        id: String(surah),
        title: { ar, en },
        ayat: ayat.map(({ ayah, text }) => ({ ayah, text })),
      };
    });
  }
  const [filter, direction] = WRITTEN[planet];
  const found = await Content.find({ status: "published", ...filter })
    .select(
      "rootId code title arabic.title ageBand ageBands level levels type domain material video.status",
    )
    .sort({ createdAt: direction, _id: direction })
    .lean();
  return arrange(found, order, root).map((item) => ({
    id: root(item),
    contentId: item._id,
    code: item.code ?? null,
    title: { en: item.title, ar: item.arabic?.title ?? null },
    ageBand: item.ageBand,
    ageBands: bandsOf(item),
    level: item.level ?? null,
    levels: levelsOf(item),
    // Whether a child can open it on the planet, so a task can be linked to it
    playable: playable(item),
  }));
}

/** Every published task in order, on a planet or not. A linked task stays on its content's planet. */
async function tasksInOrder() {
  const found = await Content.find({ status: "published", type: "task" })
    .select("rootId link.kind")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  return arrange(found, await orderOf(TASKS), root).map((task) => ({
    id: root(task),
    contentId: task._id,
    linked: Boolean(task.link?.kind),
  }));
}

/** GET /content/planets */
export async function listPlanets(req, res) {
  const [tasks, ...lists] = await Promise.all([tasksInOrder(), ...ORDERED_PLANETS.map(itemsOf)]);
  const planets = Object.fromEntries(ORDERED_PLANETS.map((planet, i) => [planet, lists[i]]));
  res.json({ status: "success", planets, tasks });
}

/** The order of all the tasks once these, which are one planet's, took a new order among themselves. */
async function withTasks(items) {
  const all = (await tasksInOrder()).map(({ id }) => id);
  const moved = new Set(items);
  if (items.some((id) => !all.includes(id))) return null;
  const next = items.values();
  return all.map((id) => (moved.has(id) ? next.next().value : id));
}

/**
 * PUT /content/planets/:planet/order: every item of the planet, in its new order. For `tasks`, the
 * tasks of one planet or the family tasks.
 */
export async function savePlanetOrder(req, res) {
  const planet = [...ORDERED_PLANETS, TASKS].find((name) => name === req.params.planet);
  if (!planet) throw new AppError(404, "Unknown planet");
  let items = req.body.items.map(String);

  // Something was published, moved or withdrawn since the page opened: it must be read again
  if (planet === TASKS) {
    items = await withTasks(items);
  } else {
    const now = new Set((await itemsOf(planet)).map(({ id }) => id));
    if (items.length !== now.size || items.some((id) => !now.has(id))) items = null;
  }
  if (!items) {
    throw new AppError(409, "This planet's content has changed. Load it again.");
  }
  const saved = await PlanetOrder.findOneAndUpdate(
    { planet },
    { $set: { items, updatedBy: req.user._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  await recordAudit({
    actor: req.user,
    action: "planet_order.saved",
    target: { type: "PlanetOrder", id: saved._id },
    meta: { field: planet, reason: `${items.length} items` },
  });
  res.json({ status: "success", items: saved.items });
}
