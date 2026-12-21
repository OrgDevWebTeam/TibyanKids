// The order children get a planet's content in, as the content admin arranged it on Planets Content.
// A planet nobody arranged keeps the order it had before.
import PlanetOrder from "../Models/PlanetOrder.js";

/** The saved order of a planet (ids as text), or null. */
export const orderOf = async (planet) =>
  (
    await PlanetOrder.findOne({ planet: { $eq: planet } })
      .select("items")
      .lean()
  )?.items ?? null;

/** The items in the saved order. What it does not name, such as new content, stays after it. */
export function arrange(items, order, idOf) {
  if (!order) return items;
  const place = new Map(order.map((id, index) => [id, index]));
  const at = (item) => place.get(String(idOf(item))) ?? order.length;
  return [...items].sort((a, b) => at(a) - at(b));
}
