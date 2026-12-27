// What a child's own login may call. Nothing else works with it: a route that is not on this list is
// refused in authenticate, so a new route stays closed to children until it is added here.
// The parent's side is left out on purpose: PIN, consent, observations (only a parent marks a task), booking, messages,
// notifications, general reports, settings and every deletion.

const ID = "[0-9a-f]{24}";
const CODE = "[A-Za-z0-9_-]{1,60}";

// Under /children/<the child's own id>
const OWN = [
  ["GET", ""],
  ["GET", "/photo"],
  ["GET", "/name-clip"],
  ["GET", "/today"],
  ["PUT", "/pet"],
  ["GET", "/planet-progress"],
  ["GET", "/quran-progress"],
  ["GET", "/planet-time/[a-z]{1,20}"],
  ["POST", "/planet-time/[a-z]{1,20}"],
  ["GET", "/faith/lesson"],
  ["POST", `/faith/questions/${CODE}/answer`],
  ["POST", "/faith/lesson/complete"],
  ["GET", "/character/lesson"],
  ["POST", "/character/lesson/complete"],
  ["POST", `/character/questions/${CODE}/answer`],
  ["GET", "/growth"],
  ["GET", "/rewards"],
  ["GET", "/profile"],
  ["GET", "/tasks"],
  ["POST", "/tasks/after-planet"],
  ["POST", `/tasks/${ID}/reflect`],
  ["POST", `/stories/${ID}/complete`],
  ["POST", "/recitation-attempts"],
  ["POST", "/quran-sessions"],
  ["GET", "/quran-sessions/current"],
  ["POST", `/quran-sessions/${ID}/attempts`],
  ["GET", "/arabic/items"],
  ["GET", "/arabic/progress"],
  ["POST", `/arabic/letters/${CODE}/complete`],
  ["POST", `/arabic/words/${CODE}/attempts`],
  ["POST", `/arabic/meanings/${CODE}/answer`],
  ["POST", `/arabic/questions/${CODE}/answer`],
  ["GET", "/placement"],
  ["POST", "/placement"],
  ["POST", `/placement/${ID}/answers`],
  ["POST", `/placement/${ID}/readings/${CODE}`],
  ["GET", "/bookings"],
  ["POST", `/bookings/${ID}/room`],
  ["GET", "/group-sessions"],
  ["POST", `/group-sessions/${ID}/room`],
].map(([method, path]) => ({ method, path: new RegExp(`^${path}$`) }));

// The same text for every child
const SHARED = [/^\/quran\/ayat$/, /^\/quran\/ayat\/\d{1,3}\/\d{1,3}$/];

// Only with ?childId=<the child's own id>, so the answer is for this child's age
const FOR_CHILD = [
  /^\/content$/,
  new RegExp(`^/content/${ID}$`),
  new RegExp(`^/content/${ID}/media$`),
  new RegExp(`^/stories/${ID}/task$`),
];

const API = "/api/v1";

/**
 * True when a login of this child may make this request. `url` is the address exactly as it came in
 * (req.originalUrl). Anything written in another way, such as an encoded letter, is refused.
 */
export function childMayCall({ method, url }, childId) {
  const [address, ...rest] = String(url).split("?");
  if (!address.startsWith(`${API}/`)) return false;
  const path = address.slice(API.length);

  const own = `/children/${childId}`;
  if (path === own || path.startsWith(`${own}/`)) {
    const part = path.slice(own.length);
    return OWN.some((route) => route.method === method && route.path.test(part));
  }
  if (method === "POST" && !rest.length && new RegExp(`^/content/${ID}/reports$`).test(path))
    return true;
  if (method !== "GET") return false;
  if (SHARED.some((pattern) => pattern.test(path))) return true;

  // Exactly one childId, so no second one can be read instead
  const asked = new URLSearchParams(rest.join("?")).getAll("childId");
  return (
    FOR_CHILD.some((pattern) => pattern.test(path)) &&
    asked.length === 1 &&
    asked[0] === String(childId)
  );
}
