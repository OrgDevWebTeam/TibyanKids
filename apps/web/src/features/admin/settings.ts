// What the Settings page knows about a change before it is sent: what differs from the saved values,
// what is wrong, and what needs the admin's password. The API decides all of it again.

export type SettingKey =
  | "timeZone"
  | "supportEmail"
  | "defaultLanguage"
  | "parentConsent"
  | "childDataReason"
  | "auditRetentionDays"
  | "inactiveChildMonths"
  | "adminTwoStep"
  | "adminIdleMinutes"
  | "reauthMinutes";
export type SettingValue = string | number | boolean | null;
export type Setting = {
  value: SettingValue;
  /** "saved_only": kept, and nothing uses it yet. */
  state: "active" | "saved_only" | "locked" | "unavailable";
  risk: boolean;
  options?: (string | number)[];
  min?: number;
  max?: number;
};
export type SavedSettings = { version: number; settings: Record<SettingKey, Setting> };
export type SettingsAnswer = SavedSettings & { events: { setting: string; auditId: string }[] };
/** What was typed or chosen, by setting. A number field keeps its text. */
export type Drafts = Partial<Record<SettingKey, SettingValue>>;

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** The value as it would be saved. */
function clean(key: SettingKey, value: SettingValue): SettingValue {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (key === "supportEmail") return text.toLowerCase() || null;
  if (key === "auditRetentionDays") return /^\d+$/.test(text) ? Number(text) : text || null;
  return text;
}

/** The settings that differ from the saved ones. Putting a value back takes it off the list. */
export function changedKeys({ settings }: SavedSettings, drafts: Drafts): SettingKey[] {
  return (Object.keys(settings) as SettingKey[]).filter(
    (key) => key in drafts && clean(key, drafts[key]!) !== settings[key].value,
  );
}

/** The texts in admin.settings.errors. */
export type Problem = "email" | "tooShort" | "days";

export function problemsIn(
  saved: SavedSettings,
  drafts: Drafts,
): Partial<Record<SettingKey, Problem>> {
  const problems: Partial<Record<SettingKey, Problem>> = {};
  for (const key of changedKeys(saved, drafts)) {
    const value = clean(key, drafts[key]!);
    const { min = 0, max = Infinity } = saved.settings[key];
    if (key === "supportEmail" && !(typeof value === "string" && EMAIL.test(value)))
      problems[key] = "email";
    if (key === "auditRetentionDays") {
      if (value === null || Number(value) < min) problems[key] = "tooShort";
      else if (typeof value !== "number" || value > max) problems[key] = "days";
    }
  }
  return problems;
}

export const needsPassword = ({ settings }: SavedSettings, keys: SettingKey[]): SettingKey[] =>
  keys.filter((key) => settings[key].risk);

/** Each change with the value it replaces, as the API wants them. */
export function settingChanges(saved: SavedSettings, drafts: Drafts) {
  const changes: Partial<Record<SettingKey, { from: SettingValue; to: SettingValue }>> = {};
  for (const key of changedKeys(saved, drafts))
    changes[key] = { from: saved.settings[key].value, to: clean(key, drafts[key]!) };
  return changes;
}
