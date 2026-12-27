import { useLoaderData } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { getAvailability } from "@/features/teacher/api/availability-api";
import { listBookings } from "@/features/teacher/api/bookings-api";
import { listGroupSessions, listPastGroupSessions } from "@/features/teacher/api/group-api";
import { getSession } from "@/shared/session/session-store";
import { type Data, AvailabilityEditor } from "@/features/teacher/components/availability-editor";

// Availability: the teacher's weekly hours, the same every week. A booked hour is locked and opens its sheet.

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
