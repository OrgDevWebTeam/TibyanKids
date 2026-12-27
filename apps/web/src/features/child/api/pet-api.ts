import { type ApiResult, apiRequest } from "@/shared/api/client";
import { type Pet, choosePet, chosenPet, isPet } from "@/features/child/utils/pet-choice";

/** Saves the child's pet (PUT /api/v1/children/:id/pet), then keeps it on this device. */
export async function savePet(
  token: string,
  childId: string,
  pet: Pet,
): Promise<ApiResult<unknown>> {
  const result = await apiRequest<{ pet: Pet }>(
    `/api/v1/children/${encodeURIComponent(childId)}/pet`,
    { method: "PUT", token, body: { pet } },
  );
  if (result.ok) choosePet(childId, pet);
  return result;
}

/** The child's pet: the API's, else the one kept on this device. */
export function syncPet(
  token: string,
  childId: string,
  saved: string | null | undefined,
): Pet | undefined {
  // A pet chosen before the API kept them is sent to it, so the child is not asked again
  const here = chosenPet(childId);
  if (isPet(saved)) {
    if (saved !== here) choosePet(childId, saved);
    return saved;
  }
  if (saved === null && here) void savePet(token, childId, here);
  return here;
}
