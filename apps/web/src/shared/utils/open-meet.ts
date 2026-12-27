import { type ApiResult } from "@/shared/api/client";
import { type Room } from "@/shared/api/sessions-api";

/** Opens the lesson's Google Meet in a new tab; false when there is no link. */
export async function openMeet(askRoom: () => Promise<ApiResult<Room>>): Promise<boolean> {
  // The tab opens in the tap itself, so the browser does not block it
  const tab = window.open("", "_blank");
  const result = await askRoom();
  if (!result.ok) {
    tab?.close();
    return false;
  }
  if (!tab) {
    window.open(result.data.url, "_blank", "noopener,noreferrer");
    return true;
  }
  // Google Meet gets no way back to this page.
  tab.opener = null;
  tab.location.replace(result.data.url);
  return true;
}
