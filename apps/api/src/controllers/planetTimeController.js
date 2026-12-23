// The time a child has left on a planet today (docs/contracts/admin-plans.md, "Limits")
import { TIMED_PLANETS } from "../Models/PlanetTime.js";
import { onPlanet, planetTime } from "../planets/planetTime.js";
import AppError from "../utils/AppError.js";
import { activeChild } from "../utils/findMyChild.js";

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

/** POST /children/:id/planet-time/:planet: the child is on the planet now. */
export async function addPlanetTime(req, res) {
  const planet = planetOf(req);
  res.json({ status: "success", ...(await onPlanet(await activeChild(req), planet)) });
}
