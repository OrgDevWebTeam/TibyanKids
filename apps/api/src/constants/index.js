export const DOMAINS = ["faith", "quran", "arabic", "character", "future_skills"];
// The last band is 12 and over, up to MAX_CHILD_AGE (Osama, 17/12). Its stored name stays "12-14",
// as content, competencies and sessions already hold it.
export const AGE_BANDS = ["6-8", "9-11", "12-14"];

// The ages a parent can add a child at (Osama, 17/12: up to 18, the CRS said 14)
export const MIN_CHILD_AGE = 6;
export const MAX_CHILD_AGE = 18;
export const LANGUAGES = ["ar", "en"];
export const ROLES = [
  "child",
  "parent",
  "teacher",
  "content_admin",
  "reviewer",
  "platform_admin",
  "analytics_support",
];

// The longest name a user can have. The registration check and the User model both use it, so a
// name that passes the check can always be saved.
export const USER_NAME_MAX_LENGTH = 80;

// The longest name a child can have. The validation and the Child model both use it. It matches the
// limit of the child form in the web app.
export const CHILD_NAME_MAX_LENGTH = 50;

// The longest nickname a child can have. The validation and the Child model both use it.
export const CHILD_NICKNAME_MAX_LENGTH = 50;

// The largest profile picture we store, after it has been resized
export const CHILD_PHOTO_MAX_BYTES = 500 * 1024;

// The largest file a parent can upload, before it is resized
export const CHILD_PHOTO_MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export const GENDERS = ["male", "female"];

export const CHILD_PETS = Object.freeze(["rabbit", "cat", "dog", "bird"]);
export const CHILD_AVATAR_IDS = Object.freeze([
  "girl-34",
  "girl-38",
  "girl-17",
  "girl-40",
  "girl-33",
  "boy-11",
  "boy-12",
  "boy-18",
  "boy-20",
  "boy-19",
]);
