// The time a child has left on a planet today (docs/contracts/admin-plans.md, "Limits")
import { TIMED_PLANETS } from "../models/PlanetTime.js";
import { onPlanet, planetTime } from "../services/planetTime.js";
import { keepSession } from "../../quran/services/quranSessions.js";
import AppError from "../../../shared/AppError.js";
import { activeChild } from "../../../shared/security/findMyChild.js";

const planetOf = (req) => {
  const planet = TIMED_PLANETS.find((name) => name === req.params.planet);
  if (!planet) throw new AppError(404, "Planet not found");
  return planet;
};

/** GET /children/:id/planet-time/:planet: before the planet opens. */
export async function getPlanetTime(req, res) {
  const planet = planetOf(req);
  res.json({ status: "success", ...(await planetTime(await activeChild(req), planet)) });
}

/**
 * POST /children/:id/planet-time/:planet: the child is on the planet now. `{ "arrived": true }`: they
 * came to it just now, so the time before is not counted.
 */
export async function addPlanetTime(req, res) {
  const planet = planetOf(req);
  const child = await activeChild(req);
  const time = await onPlanet(child, planet, { arrived: req.body?.arrived === true });
  // The Quran session lasts as long as the plan's time
  if (planet === "quran") await keepSession(child._id, time.over);
  res.json({ status: "success", ...time });
}
