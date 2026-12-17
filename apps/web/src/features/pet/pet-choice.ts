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

// The child's space buddy (Figma "Child World · 6–8", section 4 · Pet). The API keeps
// the choice (pet-api.ts). A copy stays on this device, per child, so every screen of the child's
// world draws the pet without waiting; the pet screen and the home bring it up to date.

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

/**
 * The pet in its ship (CW/Pet in ship, Brand assets), for the Space home's pet dock: quiet
 * ("Default") and waving ("Greeting", the first visit only). 256px, about twice the desktop size.
 */
export const PET_SHIP_ART: Record<Pet, { quiet: string; waving: string }> = {
  rabbit: { quiet: rabbitShipUrl, waving: rabbitWaveUrl },
  cat: { quiet: catShipUrl, waving: catWaveUrl },
  dog: { quiet: dogShipUrl, waving: dogWaveUrl },
  bird: { quiet: birdShipUrl, waving: birdWaveUrl },
};

/** Where the choices are kept: child id to pet. */
export const PETS_STORAGE_NAME = "tibyan.pets.v1";

export function isPet(value: unknown): value is Pet {
  return typeof value === "string" && (PETS as readonly string[]).includes(value);
}

// Storage can be missing or full (private windows, blocked site data): every access is guarded,
// and the child is asked again next time.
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
