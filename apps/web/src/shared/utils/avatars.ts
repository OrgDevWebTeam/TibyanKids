import boy11 from "@/assets/avatars/boy-11.webp";
import boy12 from "@/assets/avatars/boy-12.webp";
import boy18 from "@/assets/avatars/boy-18.webp";
import boy19 from "@/assets/avatars/boy-19.webp";
import boy20 from "@/assets/avatars/boy-20.webp";
import girl17 from "@/assets/avatars/girl-17.webp";
import girl33 from "@/assets/avatars/girl-33.webp";
import girl34 from "@/assets/avatars/girl-34.webp";
import girl38 from "@/assets/avatars/girl-38.webp";
import girl40 from "@/assets/avatars/girl-40.webp";
import { AVATAR_IDS, type AvatarId, type Gender } from "@/shared/api/children-api";

// The ready-made avatars (Figma "Parent Dashboard", "Photo upload": Brand assets, Avatars), drawn
// at twice the 64px option so they stay sharp. The component's rule: Add Child, where the gender is
// not known yet, shows them all, girls then boys; editing a child whose gender is set shows only
// the ones that match it.

const IMAGES: Record<AvatarId, string> = {
  "girl-34": girl34,
  "girl-38": girl38,
  "girl-17": girl17,
  "girl-40": girl40,
  "girl-33": girl33,
  "boy-11": boy11,
  "boy-12": boy12,
  "boy-18": boy18,
  "boy-20": boy20,
  "boy-19": boy19,
};

export function avatarImage(id: AvatarId): string {
  return IMAGES[id];
}

export const GIRL_AVATARS = AVATAR_IDS.filter((id) => id.startsWith("girl-"));
export const BOY_AVATARS = AVATAR_IDS.filter((id) => id.startsWith("boy-"));

/** The avatars to offer: the ones that match the child's gender, or all of them. */
export function avatarsFor(gender?: Gender): AvatarId[] {
  if (gender === "female") return GIRL_AVATARS;
  if (gender === "male") return BOY_AVATARS;
  return [...AVATAR_IDS];
}

/** "Girl avatar {n}" and "Boy avatar {n}": what a screen reader says for each. */
export type AvatarLabels = { avatarGirl: string; avatarBoy: string };

/**
 * The avatars as the photo field offers them: each with its drawing and its label, which gives its
 * place among the avatars of its kind ("Girl avatar 2").
 */
export function avatarChoices(
  ids: readonly AvatarId[],
  labels: AvatarLabels,
): { id: AvatarId; image: string; label: string }[] {
  return ids.map((id) => {
    const girl = id.startsWith("girl-");
    const place = ids.filter((item) => item.startsWith("girl-") === girl).indexOf(id) + 1;
    const label = (girl ? labels.avatarGirl : labels.avatarBoy).replace("{n}", String(place));
    return { id, image: IMAGES[id], label };
  });
}

/**
 * What a child's round picture shows: the photo, else the chosen avatar; nothing means the initial.
 * Saving one removes the other (whatever was saved last stays), so both are rarely there at once.
 */
export function childPicture(
  photo: string | undefined,
  avatarId: AvatarId | null | undefined,
): string | undefined {
  return photo ?? (avatarId ? avatarImage(avatarId) : undefined);
}
