import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router";
import { AlertBanner, Button, Dialog, SelectField, Skeleton, TextField } from "@tibyan/ui";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import {
  ACCOUNT_SITES,
  changedKeys,
  needsPassword,
  problemsIn,
  settingChanges,
  type Drafts,
  type SavedSettings,
  type SettingKey,
  type SettingsAnswer,
  type SettingValue,
} from "@/features/admin/utils/settings";
import { ShieldCheckIcon } from "@/shared/components/dashboard-icons";
import { formatTemplate, plural } from "@/shared/i18n/format";
import { apiRequest } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { LaunchChecks } from "@/features/admin/components/launch-checks";
import { MailAccount } from "@/features/admin/components/mail-account";
import { PaymentAccount } from "@/features/admin/components/payment-account";
import { TwoStep } from "@/features/admin/components/two-step";
import {
  colon,
  useText,
  consequence,
  Field,
  Toggle,
  SettingsTop,
  SettingsNav,
  UnsavedSettings,
  type SECTIONS,
  panel,
  link,
} from "./platform-settings-parts";

const path = "/api/v1/admin/settings";

type Section = (typeof SECTIONS)[number];

/** The platform's settings, saved together. */
export function Settings({ token }: { token: string }) {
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
      <SettingsTop status={status} done={done} failure={failure} wrong={wrong} />
      <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <SettingsNav active={active} activate={activate} />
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
      <UnsavedSettings
        dirty={dirty}
        wrong={wrong}
        keys={keys}
        risky={risky}
        busy={busy}
        draft={draft}
        fail={fail}
        save={save}
      />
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
