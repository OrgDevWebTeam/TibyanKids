import { type ApiResult } from "@/shared/api/client";
import { type PastSession } from "@/shared/api/past-sessions-api";

export type FamilyPast = { sessions: PastSession[]; familyTimeZone: string };

/** Every child's past sessions together, or none when one could not be read. */
export function mergePast(answers: ApiResult<FamilyPast>[]): FamilyPast | undefined {
  // A child the API refuses or does not find simply has none
  const sessions: PastSession[] = [];
  let familyTimeZone: string | undefined;
  for (const answer of answers) {
    if (answer.ok) {
      sessions.push(...answer.data.sessions);
      familyTimeZone ??= answer.data.familyTimeZone;
    } else if (answer.error.kind !== "forbidden" && answer.error.kind !== "not-found") {
      return undefined;
    }
  }
  return {
    sessions: sessions.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)),
    familyTimeZone: familyTimeZone ?? "UTC",
  };
}
