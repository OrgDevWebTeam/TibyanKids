import birdWaveUrl from "@/assets/pets/bird-ship-wave.webp";
import birdShipUrl from "@/assets/pets/bird-ship.webp";
import birdUrl from "@/assets/pets/bird.webp";
import catWaveUrl from "@/assets/pets/cat-ship-wave.webp";
import catShipUrl from "@/assets/pets/cat-ship.webp";
import catUrl from "@/assets/pets/cat.webp";
import dogWaveUrl from "@/assets/pets/dog-ship-wave.webp";
import dogShipUrl from "@/assets/pets/dog-ship.webp";
import dogUrl from "@/assets/pets/dog.webp";
import rabbitWaveUrl from "@/assets/pets/rabbit-ship-wave.webp";
import rabbitShipUrl from "@/assets/pets/rabbit-ship.webp";
import rabbitUrl from "@/assets/pets/rabbit.webp";

// The child's pet. The API keeps the choice; the copy on this device draws it without waiting.

/** The pets of the design, in the frames' order. */
export const PETS = ["rabbit", "cat", "dog", "bird"] as const;

export type Pet = (typeof PETS)[number];

/** The pets' art (Brand assets, exported from the frames at twice the desktop size). */
export const PET_ART: Record<Pet, string> = {
  rabbit: rabbitUrl,
  cat: catUrl,
  dog: dogUrl,
  bird: birdUrl,
};

/** The pet in its ship, for the Space home's pet dock: quiet and waving. 256px, about twice the desktop size. */
export const PET_SHIP_ART: Record<Pet, { quiet: string; waving: string }> = {
  rabbit: { quiet: rabbitShipUrl, waving: rabbitWaveUrl },
  cat: { quiet: catShipUrl, waving: catWaveUrl },
  dog: { quiet: dogShipUrl, waving: dogWaveUrl },
  bird: { quiet: birdShipUrl, waving: birdWaveUrl },
};

/** Where the choices are kept: child id to pet. */
export const PETS_STORAGE_NAME = "tibyan.pets.v1";

/** Whether it is one of the pets. */
export function isPet(value: unknown): value is Pet {
  return typeof value === "string" && (PETS as readonly string[]).includes(value);
}

/** The pets chosen on this device. */
function readChoices(): Record<string, unknown> {
  try {
    const value = JSON.parse(localStorage.getItem(PETS_STORAGE_NAME) ?? "{}") as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The pet this child chose on this device, if any. */
export function chosenPet(childId: string): Pet | undefined {
  const pet = readChoices()[childId];
  return isPet(pet) ? pet : undefined;
}

/** Keeps the child's pet on this device. */
export function choosePet(childId: string, pet: Pet): void {
  try {
    localStorage.setItem(PETS_STORAGE_NAME, JSON.stringify({ ...readChoices(), [childId]: pet }));
  } catch {
    // Not saved: the pet screen shows again next time.
  }
}
