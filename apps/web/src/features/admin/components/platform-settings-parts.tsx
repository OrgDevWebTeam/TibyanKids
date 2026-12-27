import type { ReactNode, RefObject, Dispatch, SetStateAction } from "react";
import type { Setting, SettingKey, SettingValue } from "@/features/admin/utils/settings";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber, formatTemplate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { Link } from "react-router";
import { AlertBanner, Button } from "@tibyan/ui";
import { shortId } from "@/features/admin/utils/audit-format";
import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ShieldCheckIcon,
} from "@/shared/components/dashboard-icons";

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

/** The settings' words, and a value as a person reads it. */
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

/** A setting that is on or off. */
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

type SettingsTopProps = {
  status: RefObject<HTMLDivElement | null>;
  done: { setting: string; auditId: string }[] | undefined;
  failure: string | undefined;
  wrong: SettingKey[];
};

/** The title, and whether something was saved or is wrong. */
export function SettingsTop({ status, done, failure, wrong }: SettingsTopProps) {
  const { t, locale } = useText();
  const count = (n: number, forms: typeof t.unsaved) => plural(locale, n, forms);
  return (
    <div ref={status} tabIndex={-1} className="outline-none empty:hidden">
      {done && (
        <AlertBanner tone="success" title={t.savedTitle}>
          {count(done.length, t.savedCount)}{" "}
          {done.map(({ auditId }, i) => (
            <span key={auditId}>
              {i > 0 && comma[locale]}
              <Link className={link} to={`/${locale}/admin/audit`} state={{ auditId }}>
                <bdi>{shortId(auditId)}</bdi>
              </Link>
            </span>
          ))}
        </AlertBanner>
      )}
      {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
      {wrong.length > 0 && (
        <AlertBanner tone="danger" title={count(wrong.length, t.fixBefore)}>
          {t.check} {wrong.map((key) => t.labels[key]).join(comma[locale])}
        </AlertBanner>
      )}
    </div>
  );
}

type SettingsNavProps = {
  active: "email" | "general" | "site" | "payments" | "learning" | "safety" | "security" | "launch";
  activate: Dispatch<
    SetStateAction<
      "email" | "general" | "site" | "payments" | "learning" | "safety" | "security" | "launch"
    >
  >;
};

/** The sections of the page. */
export function SettingsNav({ active, activate }: SettingsNavProps) {
  const { t } = useText();
  return (
    <nav aria-labelledby="settings-sections" className={panel + " lg:sticky lg:top-24"}>
      <h2 id="settings-sections" className="mb-2 text-sm font-medium text-ink-muted">
        {t.sectionsTitle}
      </h2>
      <ul className="flex flex-wrap gap-1 text-sm font-bold lg:flex-col">
        {SECTIONS.map((section) => (
          <li key={section}>
            <button
              type="button"
              aria-current={active === section ? "true" : undefined}
              className={
                "w-full rounded-control px-3 py-2 text-start hover:bg-surface-muted aria-[current]:bg-secondary aria-[current]:text-on-secondary " +
                FOCUS_RING
              }
              onClick={() => {
                activate(section);
                const heading = document.getElementById("section-" + section);
                heading?.focus({ preventScroll: true });
                heading?.scrollIntoView({ block: "center" });
              }}
            >
              {t.sections[section]}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type UnsavedSettingsProps = {
  dirty: boolean;
  wrong: SettingKey[];
  keys: SettingKey[];
  risky: SettingKey[];
  busy: boolean;
  draft: Dispatch<SetStateAction<Partial<Record<SettingKey, SettingValue>>>>;
  fail: Dispatch<SetStateAction<string | undefined>>;
  save: () => Promise<void>;
};

/** How many changes wait, with undo and save. */
export function UnsavedSettings({
  dirty,
  wrong,
  keys,
  risky,
  busy,
  draft,
  fail,
  save,
}: UnsavedSettingsProps) {
  const { t, locale } = useText();
  const count = (n: number, forms: typeof t.unsaved) => plural(locale, n, forms);
  return (
    <div
      className={
        "flex flex-wrap items-center gap-3 rounded-card border bg-surface p-4 text-sm font-bold " +
        (dirty ? "border-primary" : "border-line")
      }
    >
      <p role="status" className="me-auto flex items-center gap-2">
        {wrong.length ? (
          <span className="flex items-center gap-2 text-danger">
            <CircleAlertIcon className="size-5" />
            {count(wrong.length, t.needFixing)}
          </span>
        ) : dirty ? (
          <>
            <ShieldCheckIcon className="size-5 text-ink-muted" />
            {count(keys.length, t.unsaved)}
            {risky.length > 0 && dot + count(risky.length, t.needReauth)}
          </>
        ) : (
          <span className="flex items-center gap-2 text-success">
            <CircleCheckIcon className="size-5" />
            {t.allSaved}
          </span>
        )}
      </p>
      <Button
        variant="ghost"
        disabled={!dirty || busy}
        onClick={() => {
          draft({});
          fail(undefined);
        }}
      >
        {t.discard}
      </Button>
      <Button disabled={!dirty || busy || wrong.length > 0} onClick={() => void save()}>
        <CheckIcon className="size-5" />
        {t.save}
      </Button>
    </div>
  );
}

export const SECTIONS = [
  "general",
  "site",
  "email",
  "payments",
  "learning",
  "safety",
  "security",
  "launch",
] as const;

export const panel = "min-w-0 rounded-card border border-line bg-surface p-5";

export const link = "font-bold text-primary underline " + FOCUS_RING;
