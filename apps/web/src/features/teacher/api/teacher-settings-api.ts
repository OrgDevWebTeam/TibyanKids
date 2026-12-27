import type { Locale } from "@/shared/i18n/config";
import { type ApiResult, apiRequest } from "@/shared/api/client";
import { BASE } from "./teacher-api";

/**
 * The teacher's settings (GET and PATCH /api/v1/teacher/settings, Mousa's contract): the dashboard's
 * language, and the time zone they read their hours and lessons in (teacher-zone.ts saves it). The
 * theme stays in the browser: the API refuses it.
 */
export type TeacherSettings = { locale: Locale; timeZone: string };

type SettingsResponse = { settings: TeacherSettings };

/** Only the fields the screen uses. */
export function toSettings({ locale, timeZone }: TeacherSettings): TeacherSettings {
  return { locale, timeZone };
}

/** Reads the teacher's settings. */
export async function getSettings(token: string): Promise<ApiResult<TeacherSettings>> {
  const result = await apiRequest<SettingsResponse>(`${BASE}/settings`, { token });
  return result.ok ? { ok: true, data: toSettings(result.data.settings) } : result;
}

/** Saves the dashboard's language (PATCH sends only what changes). */
export async function saveLocale(
  token: string,
  locale: Locale,
): Promise<ApiResult<TeacherSettings>> {
  const result = await apiRequest<SettingsResponse>(`${BASE}/settings`, {
    method: "PATCH",
    token,
    body: { locale },
  });
  return result.ok ? { ok: true, data: toSettings(result.data.settings) } : result;
}

/** Saves where the teacher is. The API keeps their hours and lessons at the same moments. */
export async function saveTimeZone(
  token: string,
  timeZone: string,
): Promise<ApiResult<TeacherSettings>> {
  const result = await apiRequest<SettingsResponse>(`${BASE}/settings`, {
    method: "PATCH",
    token,
    body: { timeZone },
  });
  return result.ok ? { ok: true, data: toSettings(result.data.settings) } : result;
}
