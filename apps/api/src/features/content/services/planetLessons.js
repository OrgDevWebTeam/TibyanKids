// A lesson for the Faith or Manners planet. Its `faith` or `manners` part tells it apart from older lessons.

/** Where a Faith lesson comes from. Ola's design shows Hadith; a Review admin checks the source. */
export const FAITH_SOURCES = ["quran", "hadith"];

/** Where a Manners moment happens (Ola: Home, School, With friends). */
export const MANNERS_PLACES = ["home", "school", "friends"];

/** Most words in one language of "What the child learns", "Situation" and "Good manner". */
export const PLANET_TEXT_MAX = 500;

/** A lesson made in Add content for the Faith or the Manners planet. */
export const isPlanetLesson = (content) =>
  content.type === "lesson" && Boolean(content.faith || content.manners);

/** Both languages of one sentence, or what is missing from it. */
const missingIn = (words) => !words?.en || !words?.ar;

/** A story's outcomes say what it works on (Building a Story asks for no competency ids). */
export const hasOutcomes = (content) =>
  content.type === "story" && Boolean(content.outcomes?.some((outcome) => outcome.trim() !== ""));

/** A story of the Story planet: its form asks for no competency ids, and its outcomes are optional. */
export const isPlanetStory = (content) =>
  content.type === "story" && content.domain === "future_skills";

/** Children watch a story of the Story planet, so it needs a video that is ready to play. */
export const storyVideoMissing = (content) =>
  isPlanetStory(content) &&
  content.material?.format !== "video" &&
  content.video?.status !== "ready";

/** What a planet lesson still needs: [code, field, message, missing]. A video being converted must finish first. */
export const PLANET_RULES = [
  ["arabic_title_missing", "arabic.title", "Add the Arabic title", (c) => !c.arabic?.title],
  ["faith_source_missing", "faith.source", "Choose the source", (c) => c.faith && !c.faith.source],
  [
    "faith_reference_missing",
    "faith.reference",
    "Add the reference",
    (c) => c.faith && !c.faith.reference,
  ],
  [
    "faith_learns_missing",
    "faith.learns",
    "Add what the child learns in both languages",
    (c) => c.faith && missingIn(c.faith.learns),
  ],
  [
    "manners_place_missing",
    "manners.place",
    "Choose where it happens",
    (c) => c.manners && !c.manners.place,
  ],
  [
    "manners_situation_missing",
    "manners.situation",
    "Add the situation in both languages",
    (c) => c.manners && missingIn(c.manners.situation),
  ],
  [
    "manners_good_manner_missing",
    "manners.goodManner",
    "Add the good manner in both languages",
    (c) => c.manners && missingIn(c.manners.goodManner),
  ],
  [
    "mission_missing",
    "mission",
    "Add the task's title and what the child does in both languages",
    (c) => c.mission && (missingIn(c.mission.title) || missingIn(c.mission.task)),
  ],
  [
    "video_not_ready",
    "video",
    "Wait for the video to be ready, or upload it again",
    (c) => c.video && c.video.status !== "ready",
  ],
];
