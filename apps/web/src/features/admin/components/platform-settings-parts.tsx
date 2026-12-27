import type { ReactNode } from "react";
import type { Setting, SettingKey, SettingValue } from "@/features/admin/utils/settings";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber, formatTemplate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

export const dot = " · ",
  colon = ": ",
  comma = { en: ", ", ar: "، " };

/** "UTC+3" for a time zone now. */
function offsetOf(zone: string) {
  const name = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(new Date())
    .find((part) => part.type === "timeZoneName")?.value;
  return (name ?? "").replace("GMT", "UTC");
}

export function useText() {
  const { dict, locale } = useI18n();
  const t = dict.admin.settings;
  /** A value as a person reads it, in a list, a summary or the audit log. */
  function say(key: SettingKey, value: SettingValue | undefined): string {
    if (value === null || value === undefined || value === "")
      return key === "adminIdleMinutes" ? t.noLimit : key === "googleClientId" ? t.off : t.notSet;
    if (typeof value === "boolean") return value ? t.on : t.off;
    if (key === "timeZone") {
      const city = (t.zones as Record<string, string>)[value] ?? String(value);
      return value === "UTC" ? "UTC" : `${city} (${offsetOf(String(value))})`;
    }
    if (key === "defaultLanguage") return t.languages[value as keyof typeof t.languages];
    if (typeof value === "string") return value;
    if (key === "reviewSamplePercent") return formatTemplate(locale, t.percent, { n: value });
    if (key.endsWith("RateLimit")) return formatNumber(locale, value);
    const units =
      key === "auditRetentionDays" || key === "trialDays"
        ? t.days
        : key === "inactiveChildMonths"
          ? t.months
          : t.minutes;
    return plural(locale, Number(value), units);
  }
  return { t, admin: dict.admin, locale, say };
}

type Risks = ReturnType<typeof useText>["t"]["risks"];
/** What this exact change leads to. */
export function consequence(
  risks: Risks,
  key: SettingKey,
  { from, to }: { from: SettingValue; to: SettingValue },
): string {
  switch (key) {
    case "childDataReason":
      return to ? risks.reasonOn : risks.reasonOff;
    case "auditRetentionDays":
      return risks.retention;
    case "inactiveChildMonths":
      return risks.inactive;
    case "adminIdleMinutes":
      return from === null || Number(to) < Number(from) ? risks.idleShorter : risks.idleLonger;
    case "adminTwoStep":
      return to ? risks.twoStepOn : risks.twoStepOff;
    case "siteAddress":
      return risks.site;
    case "googleClientId":
      return to ? risks.google : risks.googleOff;
    case "trialDays":
      return risks.trial;
    case "apiRateLimit":
    case "authRateLimit":
    case "uploadRateLimit":
      return Number(to) > Number(from) ? risks.limitHigher : risks.limitLower;
    case "reauthMinutes":
      return Number(to) > Number(from) ? risks.reauthLonger : risks.reauthShorter;
    default:
      return risks.other;
  }
}

/** A control with the "High risk" badge over it. */
export function Field({ badge, children }: { badge?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      {badge}
      {children}
    </div>
  );
}

export function Toggle({
  id,
  setting,
  on,
  label,
  help,
  badge,
  busy,
  change,
}: {
  id: string;
  setting: Setting;
  on: boolean;
  label: string;
  help: string;
  badge: ReactNode;
  busy: boolean;
  change: (on: boolean) => void;
}) {
  const { t } = useText();
  const fixed = setting.state === "locked" || setting.state === "unavailable";
  const why =
    setting.state === "locked" ? t.locked : setting.state === "unavailable" ? t.unavailable : "";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={id} className="font-bold">
            {label}
          </label>
          {badge}
        </div>
        <p id={id + "-help"} className="text-ink-muted">
          {help} {why}
        </p>
      </div>
      <span className={"min-w-12 font-bold " + (fixed ? "text-ink-muted" : "")}>
        {setting.state === "unavailable" ? t.notAvailable : on ? t.on : t.off}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={on}
        disabled={fixed || busy}
        aria-describedby={id + "-help"}
        onChange={(e) => change(e.target.checked)}
        className={
          "relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-ink-muted transition-colors " +
          "before:absolute before:start-1 before:top-1 before:size-5 before:rounded-full before:bg-surface before:transition-[inset-inline-start] " +
          "checked:bg-primary checked:before:start-6 disabled:cursor-not-allowed disabled:opacity-40 " +
          FOCUS_RING
        }
      />
    </div>
  );
}
