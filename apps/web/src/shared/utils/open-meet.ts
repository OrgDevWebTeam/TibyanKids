import { type ApiResult } from "@/shared/api/client";
import { type Room } from "@/shared/api/sessions-api";

/**
 * Opens a lesson's Google Meet link in a new tab, for Join; false when the API did not give it. The
 * tab opens in the tap itself, so the browser does not block it as a pop-up; the link goes in once
 * the API gives it. A new tab keeps this page, and its session, where it is.
 */
export async function openMeet(askRoom: () => Promise<ApiResult<Room>>): Promise<boolean> {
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
