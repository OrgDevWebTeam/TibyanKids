import { type ApiResult, apiRequest } from "@/shared/api/client";
import { BASE, type Weekday } from "./teacher-api";
import { type TeacherBooking, type ApiBooking, toBooking } from "./bookings-api";

/** When the teacher teaches each week: from `start` to `end` ("24:00" is the end of the day). */
export type TeachingWindow = { weekday: Weekday; start: string; end: string };

/** The teacher's weekly hours. */
export type Availability = { timeZone: string; windows: TeachingWindow[] };

/** The teacher's weekly hours (GET /api/v1/teacher/availability). */
export async function getAvailability(token: string): Promise<ApiResult<Availability>> {
  const result = await apiRequest<Availability>(`${BASE}/availability`, { token });
  return result.ok
    ? { ok: true, data: { timeZone: result.data.timeZone, windows: result.data.windows } }
    : result;
}

/** What saving the weekly hours came to. */
export type SaveAvailability =
  | { status: "saved"; availability: Availability }
  /** Some weekly lessons fall outside the new hours: the API kept the old ones. */
  | { status: "lessons-outside"; bookings: TeacherBooking[] }
  | { status: "failed" };

/** Reads the API's answer to saving the weekly hours. Pure, so it is easy to test. */
export function toSaveResult(result: ApiResult<Availability>): SaveAvailability {
  if (result.ok) {
    return {
      status: "saved",
      availability: { timeZone: result.data.timeZone, windows: result.data.windows },
    };
  }
  const bookings = result.error.body?.bookings;
  if (result.error.status === 409 && Array.isArray(bookings)) {
    return { status: "lessons-outside", bookings: (bookings as ApiBooking[]).map(toBooking) };
  }
  return { status: "failed" };
}

/** Replaces the teacher's weekly hours (PUT /api/v1/teacher/availability). */
export async function saveAvailability(
  token: string,
  windows: TeachingWindow[],
  /** The zone the windows are in: the one the page showed. */
  timeZone: string,
): Promise<SaveAvailability> {
  const result = await apiRequest<Availability>(`${BASE}/availability`, {
    method: "PUT",
    token,
    body: {
      timeZone,
      windows: windows.map(({ weekday, start, end }) => ({ weekday, start, end })),
    },
  });
  return toSaveResult(result);
}
