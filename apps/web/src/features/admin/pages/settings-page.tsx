import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useBlocker } from "react-router";
import { AlertBanner, Button, Dialog, SelectField, Skeleton, TextField } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { shortId } from "@/features/admin/utils/audit-format";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import {
  ACCOUNT_SITES,
  changedKeys,
  needsPassword,
  problemsIn,
  settingChanges,
  type Drafts,
  type SavedSettings,
  type Setting,
  type SettingKey,
  type SettingsAnswer,
  type SettingValue,
} from "@/features/admin/utils/settings";
import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ShieldCheckIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatNumber, formatTemplate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { getSession, useSession } from "@/shared/session/session-store";
import { Denied } from "@/features/admin/components/denied";
import { LaunchChecks } from "@/features/admin/components/launch-checks";
import { MailAccount } from "@/features/admin/components/mail-account";
import { PaymentAccount } from "@/features/admin/components/payment-account";
import { TwoStep } from "@/features/admin/components/two-step";

// The platform's settings (docs/contracts/admin-settings.md). What may be chosen, what is high risk
// and what is only saved all come from the API.

const path = "/api/v1/admin/settings";
const SECTIONS = [
  "general",
  "site",
  "email",
  "payments",
  "learning",
  "safety",
  "security",
  "launch",
] as const;
type Section = (typeof SECTIONS)[number];
const panel = "min-w-0 rounded-card border border-line bg-surface p-5";
const link = "font-bold text-primary underline " + FOCUS_RING;
const dot = " · ",
  colon = ": ",
  comma = { en: ", ", ar: "، " };

export function Component() {
  const { dict } = useI18n();
  const t = dict.admin.settings;
  const session = useSession();
  if (session.status !== "signed-in") return null;
  return (
    <>
      <PageTitle title={dict.admin.pages.settings} />
      <header>
        <h1 className="text-[2rem] font-bold">{dict.admin.pages.settings}</h1>
        <p className="text-sm text-ink-muted">{t.subtitle}</p>
      </header>
      <p className="flex items-start gap-2 rounded-control bg-info-tint p-4 text-sm font-bold text-info">
        <ShieldCheckIcon className="size-5 shrink-0" />
        {t.intro}
      </p>
      {session.account.roles.includes("platform_admin") && !session.childLogin ? (
        <Settings key={session.account.userId} token={session.token} />
      ) : (
        <Denied title={t.deniedTitle} help={t.deniedRole} />
      )}
    </>
  );
}

/** "UTC+3" for a time zone now. */
function offsetOf(zone: string) {
  const name = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(new Date())
    .find((part) => part.type === "timeZoneName")?.value;
  return (name ?? "").replace("GMT", "UTC");
}

function useText() {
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

function Settings({ token }: { token: string }) {
  const { t, admin, locale, say } = useText();
  const [saved, load] = useState<SavedSettings | null>();
  const [revision, refresh] = useState(0);
  // Only what differs from the saved values
  const [drafts, draft] = useState<Drafts>({});
  const [busy, send] = useState(false);
  const [confirming, confirm] = useState(false);
  const [done, finish] = useState<SettingsAnswer["events"]>();
  const [failure, fail] = useState<string>();
  const [active, activate] = useState<Section>("general");
  const status = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void apiRequest<SavedSettings>(path, { token }).then((r) => {
      if (!live) return;
      if (r.ok) load(r.data);
      // Entered values stay on the page when only a later reading fails
      else load((old) => old ?? null);
    });
    return () => {
      live = false;
    };
  }, [token, revision]);

  const keys = saved ? changedKeys(saved, drafts) : [];
  const problems = saved ? problemsIn(saved, drafts) : {};
  const wrong = Object.keys(problems) as SettingKey[];
  const risky = saved ? needsPassword(saved, keys) : [];
  const dirty = keys.length > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname !== nextLocation.pathname &&
      // Signed out: nothing can be saved any more, and the sign-in page must open
      getSession().status === "signed-in",
  );

  if (!saved)
    return saved === null ? (
      <AlertBanner tone="danger">
        {t.loadError}
        <button
          className={"ms-3 " + link}
          onClick={() => {
            load(undefined);
            refresh((v) => v + 1);
          }}
        >
          {admin.audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-96 w-full" />
    );

  const all = saved.settings;
  const current = (key: SettingKey) => (key in drafts ? drafts[key]! : all[key].value);
  function set(key: SettingKey, value: SettingValue) {
    draft({ ...drafts, [key]: value });
    finish(undefined);
    fail(undefined);
  }
  function settled(answer: SettingsAnswer) {
    load(answer);
    draft({});
    finish(answer.events);
    fail(undefined);
    requestAnimationFrame(() => status.current?.focus());
  }
  const body = { version: saved.version, changes: settingChanges(saved, drafts) };
  async function save() {
    if (busy || !dirty || wrong.length) return;
    finish(undefined);
    fail(undefined);
    if (risky.length) {
      confirm(true);
      return;
    }
    send(true);
    const result = await apiRequest<SettingsAnswer>(path, { token, method: "POST", body });
    send(false);
    if (result.ok) {
      settled(result.data);
      return;
    }
    const { kind } = result.error;
    requestAnimationFrame(() => status.current?.focus());
    fail(kind === "conflict" ? t.stale : kind === "invalid" ? t.invalid : t.unknown);
    refresh((v) => v + 1);
  }

  const common = (key: SettingKey) => ({
    id: "setting-" + key,
    label: t.labels[key],
    error:
      problems[key] &&
      formatTemplate(locale, t.errors[problems[key]], {
        min: all[key].min ?? 0,
        max: all[key].max ?? 0,
      }).replace("{site}", ACCOUNT_SITES[key]?.[0] ?? ""),
  });
  const badge = (key: SettingKey) =>
    all[key].risk && (
      <span
        id={"risk-" + key}
        className="inline-flex items-center gap-1 rounded-md bg-danger-tint px-2 py-0.5 text-xs font-bold text-danger"
      >
        <ShieldCheckIcon className="size-3.5" />
        {t.highRisk}
      </span>
    );
  const select = (key: SettingKey) => {
    const setting = all[key];
    const value = current(key);
    return (
      <Field badge={badge(key)}>
        <SelectField
          {...common(key)}
          hint={hintOf(key)}
          value={value === null ? "" : String(value)}
          disabled={busy}
          onChange={(e) => {
            const next = setting.options?.find((option) => String(option) === e.target.value);
            if (next !== undefined) set(key, next);
          }}
          options={[
            // What it is until somebody chooses. It cannot be chosen again
            ...(setting.value === null ? [{ value: "", label: say(key, null) }] : []),
            ...(setting.options ?? []).map((option) => ({
              value: String(option),
              label: say(key, option),
            })),
          ]}
        />
      </Field>
    );
  };
  const hintOf = (key: SettingKey) =>
    all[key].state === "saved_only"
      ? t.savedOnly[key as keyof typeof t.savedOnly]
      : (t.hints as Record<string, string>)[key];
  const text = (key: SettingKey, isNumber = true) => (
    <Field badge={badge(key)}>
      <TextField
        {...common(key)}
        hint={hintOf(key)}
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        inputMode={isNumber ? "numeric" : undefined}
        maxLength={isNumber ? 6 : 200}
        placeholder={key === "googleClientId" ? t.off : t.notSet}
        disabled={busy}
        value={String(current(key) ?? "")}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  const toggle = (key: SettingKey, held = false) => (
    <Toggle
      id={"setting-" + key}
      setting={all[key]}
      on={current(key) === true}
      label={t.labels[key]}
      help={t.help[key as keyof typeof t.help]}
      badge={badge(key)}
      busy={busy || held}
      change={(on) => set(key, on)}
    />
  );
  const title = (section: Section) => (
    <div>
      <h2 id={"section-" + section} tabIndex={-1} className="text-lg font-bold outline-none">
        {t.sections[section]}
      </h2>
      <p className="text-sm text-ink-muted">{t.about[section]}</p>
    </div>
  );
  const count = (n: number, forms: typeof t.unsaved) => plural(locale, n, forms);

  return (
    <>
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
      <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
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
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="section-general" className={panel + " space-y-5"}>
            {title("general")}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              {select("timeZone")}
              <Field>
                <TextField
                  {...common("supportEmail")}
                  type="email"
                  dir="ltr"
                  autoComplete="off"
                  maxLength={254}
                  hint={hintOf("supportEmail")}
                  placeholder={t.notSet}
                  disabled={busy}
                  value={String(current("supportEmail") ?? "")}
                  onChange={(e) => set("supportEmail", e.target.value)}
                />
              </Field>
              {text("whatsappNumber", false)}
              {text("instagramUrl", false)}
              {text("youtubeUrl", false)}
              {text("facebookUrl", false)}
              {select("defaultLanguage")}
            </div>
          </section>
          <section aria-labelledby="section-site" className={panel + " space-y-5"}>
            {title("site")}
            {text("siteAddress", false)}
            {text("googleClientId", false)}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              {text("childSessionMinutes")}
            </div>
          </section>
          <section aria-labelledby="section-email" className={panel + " space-y-5"}>
            {title("email")}
            <MailAccount
              token={token}
              version={saved.version}
              changed={() => refresh((v) => v + 1)}
            />
          </section>
          <section aria-labelledby="section-payments" className={panel + " space-y-5"}>
            {title("payments")}
            <PaymentAccount token={token} />
          </section>
          <section aria-labelledby="section-learning" className={panel + " space-y-5"}>
            {title("learning")}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              {text("lessonMinutes")}
              {text("reviewSamplePercent")}
              {text("trialDays")}
            </div>
          </section>
          <section aria-labelledby="section-safety" className={panel + " space-y-5"}>
            {title("safety")}
            {toggle("parentConsent")}
            {toggle("childDataReason")}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <Field badge={badge("auditRetentionDays")}>
                <TextField
                  {...common("auditRetentionDays")}
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="off"
                  maxLength={6}
                  hint={hintOf("auditRetentionDays")}
                  placeholder={t.notSet}
                  disabled={busy}
                  value={String(current("auditRetentionDays") ?? "")}
                  onChange={(e) => set("auditRetentionDays", e.target.value)}
                />
              </Field>
              {select("inactiveChildMonths")}
            </div>
          </section>
          <section aria-labelledby="section-security" className={panel + " space-y-5"}>
            {title("security")}
            {all.adminTwoStep.state === "active" ? (
              <TwoStep token={token} on={all.adminTwoStep.value === true}>
                {/* It can always be turned off */}
                {(confirmed) => toggle("adminTwoStep", !confirmed && !current("adminTwoStep"))}
              </TwoStep>
            ) : (
              toggle("adminTwoStep")
            )}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              {select("adminIdleMinutes")}
              {select("reauthMinutes")}
              {text("authRateLimit")}
              {text("uploadRateLimit")}
              {text("apiRateLimit")}
            </div>
          </section>
          <section aria-labelledby="section-launch" className={panel + " space-y-5"}>
            {title("launch")}
            <LaunchChecks token={token} version={saved.version + revision} />
          </section>
        </div>
      </div>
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
      {confirming && (
        <ReauthDialog
          token={token}
          operations={[{ path: "/settings", values: body }]}
          title={count(risky.length, t.saveRisky)}
          summary={
            <ul>
              {/* The password covers everything that is sent, so all of it is listed */}
              {[...risky, ...keys.filter((key) => !risky.includes(key))].map((key) => (
                <li key={key}>
                  {t.labels[key] + colon}
                  <bdi>{say(key, body.changes[key]!.from)}</bdi> {locale === "ar" ? "←" : "→"}{" "}
                  <bdi>{say(key, body.changes[key]!.to)}</bdi>
                </li>
              ))}
            </ul>
          }
          risk={risky.map((key) => (
            <span key={key} className="block">
              {consequence(t.risks, key, body.changes[key]!)}
            </span>
          ))}
          success={t.savedTitle}
          conflict={t.stale}
          close={() => {
            confirm(false);
            // It may have failed, or been overtaken. What was entered stays
            refresh((v) => v + 1);
          }}
          finish={(receipt) => {
            confirm(false);
            settled(receipt as unknown as SettingsAnswer);
          }}
        />
      )}
      {blocker.state === "blocked" && (
        <Dialog
          open
          title={t.leaveTitle}
          closeLabel={admin.customers.cancel}
          onClose={() => blocker.reset()}
          actions={
            <>
              <Button variant="ghost" onClick={() => blocker.proceed()}>
                {t.leave}
              </Button>
              <Button onClick={() => blocker.reset()}>{t.stay}</Button>
            </>
          }
        >
          {count(keys.length, t.leaveHelp)}
        </Dialog>
      )}
    </>
  );
}

type Risks = ReturnType<typeof useText>["t"]["risks"];
/** What this exact change leads to. */
function consequence(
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
function Field({ badge, children }: { badge?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      {badge}
      {children}
    </div>
  );
}

function Toggle({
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
