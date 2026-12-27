import { type LevelName } from "@/shared/utils/levels";
import { type ApiResult, apiDownload, apiRequest } from "./client";

/** A child profile as the screens use it. */
export type ChildProfile = {
  id: string;
  displayName: string;
  hasPin: boolean;
};

/**
 * What Add Child sends: the API needs a name and the full date of birth (YYYY-MM-DD); the rest is
 * optional, and a field the API does not know is refused (400), so only these are sent.
 */
export type NewChild = {
  name: string;
  dateOfBirth: string;
  nickname?: string;
  gender?: Gender;
  avatarId?: AvatarId;
  homeLanguage?: HomeLanguage;
  interests?: string[];
};

/** The API's genders (optional on a child). */
export type Gender = "male" | "female";

/**
 * The ready-made avatars (#168, `CHILD_AVATAR_IDS`), in the design's order: Figma's "Avatar image"
 * component, Girl 34, 38, 17, 40, 33, then Boy 11, 12, 18, 20, 19.
 */
export const AVATAR_IDS = [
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
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

/** Whether it is one of the avatars. */
export function isAvatarId(value: unknown): value is AvatarId {
  return AVATAR_IDS.some((id) => id === value);
}

/** A child as the API returns it; only the fields the screens use. */
type ApiChild = { id: string; name: string; hasPin?: boolean };

// `hasPin` says whether the profile picker must ask for the child's PIN (FR-AUTH-002).
function toChildProfile(child: ApiChild): ChildProfile {
  return { id: child.id, displayName: child.name, hasPin: child.hasPin === true };
}

/** Outcome of checking a child's PIN on the profile picker (G08). */
export type PinCheck = "accepted" | "wrong-pin" | "locked" | "no-pin" | "failed";

/** Adds a child to the signed-in parent's family (POST /api/v1/children). */
export async function createChild(
  token: string,
  child: NewChild,
): Promise<ApiResult<ChildProfile>> {
  const result = await apiRequest<{ child: ApiChild }>("/api/v1/children", {
    method: "POST",
    token,
    body: child,
  });
  return result.ok ? { ok: true, data: toChildProfile(result.data.child) } : result;
}

/** The API's age bands (6–8, 9–11, 12 and over, still named "12-14"). It works the band out from the date of birth. */
export type AgeBand = "6-8" | "9-11" | "12-14";

/** The language spoken at home, as the API stores it. */
export type HomeLanguage = "ar" | "en";

/** A level the API keeps for a track, from 0 to 5 (set by onboarding or the placement test). */
export type TrackLevel = 0 | 1 | 2 | 3 | 4 | 5;

/** A child as the parent dashboard shows it. */
export type ChildDetails = {
  level?: LevelName | null;
  id: string;
  name: string;
  nickname?: string;
  gender?: Gender;
  /** YYYY-MM-DD, as a date input gives it. */
  dateOfBirth: string;
  ageBand?: AgeBand;
  homeLanguage: HomeLanguage;
  interests: string[];
  /** Onboarding (FE-04): what the family wants, and when the child usually learns. */
  learningGoals: string[];
  preferredSchedule?: string;
  /** Missing until onboarding or the placement test sets them. */
  arabicLevel?: TrackLevel;
  quranLevel?: TrackLevel;
  /** Whether the child's profile is locked with a PIN. */
  hasPin: boolean;
  /** A child is `pending_consent` until the parent's consent is recorded (#136). */
  status: "pending_consent" | "active" | "archived";
  /** The ready-made avatar the parent chose, or null (#168). */
  avatarId: AvatarId | null;
  /** Whether the API keeps a photo of the child (#166); missing when the API does not say. */
  hasPhoto?: boolean;
  /** The space buddy the child chose, as the API names it; null before that. */
  pet: string | null;
  /**
   * The week of the child's journey ("Week 12 of the journey"), from 1.
   */
  journeyWeek?: number;
};

type ApiChildDetails = {
  level?: LevelName | null;
  id: string;
  name: string;
  nickname?: string;
  gender?: Gender;
  avatarId?: string | null;
  hasPhoto?: boolean;
  pet?: string | null;
  dateOfBirth: string;
  ageBand?: AgeBand;
  homeLanguage?: HomeLanguage;
  interests?: string[];
  learningGoals?: string[];
  preferredSchedule?: string;
  arabicLevel?: TrackLevel;
  quranLevel?: TrackLevel;
  hasPin?: boolean;
  status: ChildDetails["status"];
  journeyWeek?: unknown;
};

/** A child as the pages use it. */
function toChildDetails(child: ApiChildDetails): ChildDetails {
  return {
    id: child.id,
    name: child.name,
    ...(child.nickname ? { nickname: child.nickname } : {}),
    ...(child.gender ? { gender: child.gender } : {}),
    // The API sends a full timestamp at midnight UTC.
    dateOfBirth: child.dateOfBirth.slice(0, 10),
    ageBand: child.ageBand,
    level: child.level,
    homeLanguage: child.homeLanguage ?? "ar",
    interests: child.interests ?? [],
    learningGoals: child.learningGoals ?? [],
    ...(child.preferredSchedule ? { preferredSchedule: child.preferredSchedule } : {}),
    ...(child.arabicLevel === undefined ? {} : { arabicLevel: child.arabicLevel }),
    ...(child.quranLevel === undefined ? {} : { quranLevel: child.quranLevel }),
    hasPin: child.hasPin === true,
    status: child.status,
    pet: child.pet ?? null,
    // An id this app has no picture for shows the initial, as no avatar does.
    avatarId: isAvatarId(child.avatarId) ? child.avatarId : null,
    ...(typeof child.hasPhoto === "boolean" ? { hasPhoto: child.hasPhoto } : {}),
    ...(Number.isInteger(child.journeyWeek) && (child.journeyWeek as number) > 0
      ? { journeyWeek: child.journeyWeek as number }
      : {}),
  };
}

/** The family's children with the fields the dashboard shows (GET /api/v1/children). */
export async function listChildDetails(token: string): Promise<ApiResult<ChildDetails[]>> {
  const result = await apiRequest<{ children: ApiChildDetails[] }>("/api/v1/children", { token });
  return result.ok ? { ok: true, data: result.data.children.map(toChildDetails) } : result;
}

/** One child with the same fields (GET /api/v1/children/:id). A child's own login may read it too. */
export async function getChildDetails(
  token: string,
  childId: string,
): Promise<ApiResult<ChildDetails>> {
  const result = await apiRequest<{ child: ApiChildDetails }>(
    `/api/v1/children/${encodeURIComponent(childId)}`,
    { token },
  );
  return result.ok ? { ok: true, data: toChildDetails(result.data.child) } : result;
}

/** What the parent can change on the child profile and in onboarding (PATCH /children/:id). */
export type ChildChanges = Partial<
  Pick<
    ChildDetails,
    | "name"
    | "nickname"
    | "gender"
    | "avatarId"
    | "dateOfBirth"
    | "homeLanguage"
    | "interests"
    | "learningGoals"
    | "preferredSchedule"
    | "arabicLevel"
    | "quranLevel"
  >
>;

/** Saves changes to a child's profile (PATCH /api/v1/children/:id). */
export async function updateChild(
  token: string,
  childId: string,
  changes: ChildChanges,
): Promise<ApiResult<ChildDetails>> {
  const result = await apiRequest<{ child: ApiChildDetails }>(
    `/api/v1/children/${encodeURIComponent(childId)}`,
    { method: "PATCH", token, body: changes },
  );
  return result.ok ? { ok: true, data: toChildDetails(result.data.child) } : result;
}

/** Deletes a child for good. */
export async function deleteChild(
  token: string,
  child: Pick<ChildDetails, "id" | "name">,
): Promise<ApiResult<void>> {
  // The API asks for the name again, so a slip of the finger deletes nothing
  const result = await apiRequest<unknown>(`/api/v1/children/${encodeURIComponent(child.id)}`, {
    method: "DELETE",
    token,
    body: { confirmName: child.name.trim() },
  });
  return result.ok ? { ok: true, data: undefined } : result;
}

/** The address of the child's photo. */
const photoPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}/photo`;

/** The child's photo, or null when they have none (GET /children/:id/photo). */
export async function getChildPhoto(
  token: string,
  childId: string,
): Promise<ApiResult<Blob | null>> {
  const result = await apiDownload(photoPath(childId), token);
  if (result.ok) return { ok: true, data: result.data.blob };
  return result.error.kind === "not-found" ? { ok: true, data: null } : result;
}

/** Saves the child's photo; only with the parent's consent (403). */
export async function saveChildPhoto(
  token: string,
  childId: string,
  photo: Blob,
): Promise<ApiResult<void>> {
  const body = new FormData();
  body.append("photo", photo);
  const result = await apiRequest<unknown>(photoPath(childId), { method: "PUT", token, body });
  return result.ok ? { ok: true, data: undefined } : result;
}

/** Removes the child's photo (DELETE /children/:id/photo, 204); the profile shows the initial. */
export async function deleteChildPhoto(token: string, childId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(photoPath(childId), { method: "DELETE", token });
  return result.ok ? { ok: true, data: undefined } : result;
}

/** What G08 shows for the API's answer to a PIN check. */
export function toPinCheck(result: ApiResult<unknown>): PinCheck {
  if (result.ok) return "accepted";
  // Five wrong PINs in a row lock the profile for a while (423, FR-AUTH-002).
  if (result.error.kind === "locked") return "locked";
  if (result.error.code === "invalid_pin") return "wrong-pin";
  if (result.error.code === "pin_not_set") return "no-pin";
  return "failed";
}

/** The address of the child's PIN. */
const pinPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}/pin`;

/** Checks a child's PIN on the server; the browser never keeps it. */
export async function verifyChildPin(
  token: string,
  childId: string,
  pin: string,
): Promise<PinCheck> {
  const result = await apiRequest<{ ok: true }>(`${pinPath(childId)}/verify`, {
    method: "POST",
    token,
    body: { pin },
  });
  return toPinCheck(result);
}

/** The child's PIN for their parent. null: it was set before a PIN could be shown. */
export async function getChildPin(
  token: string,
  childId: string,
): Promise<ApiResult<string | null>> {
  const result = await apiRequest<{ pin: string | null }>(pinPath(childId), { token });
  return result.ok ? { ok: true, data: result.data.pin } : result;
}

/** Sets or changes the child's PIN (PUT /children/:id/pin). A new PIN also ends a lock. */
export async function setChildPin(
  token: string,
  childId: string,
  pin: string,
): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(pinPath(childId), {
    method: "PUT",
    token,
    body: { pin },
  });
  return result.ok ? { ok: true, data: undefined } : result;
}

/** Removes the child's PIN (DELETE /children/:id/pin): the profile then opens without one. */
export async function removeChildPin(token: string, childId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(pinPath(childId), { method: "DELETE", token });
  return result.ok ? { ok: true, data: undefined } : result;
}
