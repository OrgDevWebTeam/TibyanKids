import { useLoaderData } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { getAvailability } from "@/features/teacher/api/availability-api";
import { listBookings } from "@/features/teacher/api/bookings-api";
import { listGroupSessions, listPastGroupSessions } from "@/features/teacher/api/group-api";
import { getSession } from "@/shared/session/session-store";
import { type Data, AvailabilityEditor } from "@/features/teacher/components/availability-editor";

// Availability (Figma "Teacher Dashboard", section 2: Empty, Selected, Saved, Booked hour
// warning; section 2b: the booked session sheet). The teacher sets their usual hours, taps or drags
// across the week's hours, then saves them as their weekly hours (PUT /teacher/availability). The
// API keeps the same hours every week, so the grid shows this week's dates and the week arrows
// only change the dates. A group session happens once: its hours are locked in its own week, as the
// teacher is busy then; tapping one opens its sheet, with its Google Meet link until it ends and its
// recording after that. An hour with a weekly lesson is locked; tapping it opens the lesson's sheet, with its
// Google Meet link (PUT /teacher/bookings/:id/meeting-link) and Cancel session
// (PATCH /teacher/bookings/:id/cancel). When usual hours would leave out a lesson's hour, the
// page asks first (Remove a booked hour?); removing it cancels the lesson and the hour goes off
// until the teacher saves.

/** Reads the teacher's hours and sessions. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [availability, bookings, groups, past] = await Promise.all([
    getAvailability(session.token),
    listBookings(session.token),
    listGroupSessions(session.token),
    listPastGroupSessions(session.token),
  ]);
  return { availability, bookings, groups, past };
}

/** The hours a teacher can be booked. */
export function Component() {
  const data = useLoaderData<Data>();
  if (!data.availability.ok || !data.bookings.ok || !data.groups.ok) return <LoadFailed />;
  return (
    <AvailabilityEditor
      // Another zone: the same hours are other cells
      key={data.availability.data.timeZone}
      availability={data.availability.data}
      bookings={data.bookings.data}
      groups={data.groups.data}
      // Only for their recordings: without them the teacher can still set the hours
      past={data.past.ok ? data.past.data : []}
    />
  );
}
