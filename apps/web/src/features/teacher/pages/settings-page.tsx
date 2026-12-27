import { AlertBanner, Button, Dialog, SelectField } from "@tibyan/ui";
import { useId, useState } from "react";
import { useLoaderData, useLocation, useNavigate } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { TeacherPlanets } from "@/features/teacher/components/teacher-planets";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, isolate, zoneName } from "@/shared/utils/session-format";
import {
  getSettings,
  saveLocale,
  type TeacherSettings,
} from "@/features/teacher/api/teacher-settings-api";
import { type Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { type ApiResult } from "@/shared/api/client";
import { getSession, signOut, useSession } from "@/shared/session/session-store";
import { type Theme, useTheme } from "@/shared/utils/theme";

// The teacher's settings (FE-08, Figma "tibyan v2", 10 · Settings: Default and Log out confirm).
// Each choice applies at once, with no Save. The language is saved on the account (PATCH
// /teacher/settings) and opens the same page in it; the theme stays in the browser, as the API
// refuses it. The time zone is read only in the API for now, so its menu shows the platform's
// zone and cannot be changed.

type Data = { settings: ApiResult<TeacherSettings> };

/** Reads the teacher's settings. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return { settings: await getSettings(session.token) };
}

/** The teacher's settings. */
export function Component() {
  const data = useLoaderData<Data>();
  const { dict } = useI18n();
  const t = dict.teacher.settings;

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPlanets page="settings" />
      {/* Above the planets, which sit behind the cards. The title is H3 on phones, H2 above. */}
      <div className="relative z-10 flex flex-col gap-8">
        <h1 className="text-2xl leading-8 font-bold text-ink lg:text-[2rem] lg:leading-10">
          {t.title}
        </h1>
        {data.settings.ok ? <SettingsCards settings={data.settings.data} /> : <LoadFailed />}
      </div>
    </>
  );
}

/** The design's order in both languages: English, then Arabic. */
const LANGUAGES: readonly Locale[] = ["en", "ar"];
const THEMES: readonly Theme[] = ["light", "dark"];

/** The account, the time zone and the notifications. */
function SettingsCards({ settings }: { settings: TeacherSettings }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.settings;
  const session = useSession();
  const name = session.status === "signed-in" ? session.name : undefined;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [theme, changeTheme] = useTheme();
  const [pending, setPending] = useState<Locale | null>(null);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const id = useId();

  async function changeLanguage(next: Locale) {
    const current = getSession();
    if (pending || next === locale || current.status !== "signed-in") return;
    setPending(next);
    setFailed(false);
    const result = await saveLocale(current.token, next);
    setPending(null);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    rememberLocale(next);
    void navigate(localizedPath(pathname, next));
  }

  function logOut() {
    signOut();
    void navigate(`/${locale}/sign-in`);
  }

  return (
    <>
      <section aria-labelledby={`${id}-language`} className={TEACHER_CARD}>
        <CardHeading id={`${id}-language`} title={t.language} hint={t.languageHint} />
        <fieldset
          aria-labelledby={`${id}-language`}
          aria-describedby={`${id}-language-hint`}
          className="pt-1.5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
            {LANGUAGES.map((code) => (
              <RadioRow
                key={code}
                name={`${id}-locale`}
                label={t.languages[code]}
                lang={code}
                checked={(pending ?? locale) === code}
                busy={pending !== null}
                onChange={() => void changeLanguage(code)}
              />
            ))}
          </div>
        </fieldset>
        {failed && <AlertBanner tone="danger">{t.languageFailed}</AlertBanner>}
      </section>

      <section aria-labelledby={`${id}-theme`} className={TEACHER_CARD}>
        <CardHeading id={`${id}-theme`} title={t.theme} hint={t.themeHint} />
        <fieldset
          aria-labelledby={`${id}-theme`}
          aria-describedby={`${id}-theme-hint`}
          className="pt-1.5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
            {THEMES.map((choice) => (
              <RadioRow
                key={choice}
                name={`${id}-theme-choice`}
                label={t.themes[choice]}
                checked={theme === choice}
                onChange={() => changeTheme(choice)}
              />
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby={`${id}-zone`} className={TEACHER_CARD}>
        <h2 id={`${id}-zone`} className={TITLE}>
          {t.timeZone}
        </h2>
        <SelectField
          id={`${id}-zone-field`}
          label={t.timeZone}
          hint={t.timeZoneHint}
          value={settings.timeZone}
          disabled
          options={[
            {
              value: settings.timeZone,
              label: zoneName(locale, dict.teacher.zone, settings.timeZone, new Date()),
            },
          ]}
        />
      </section>

      <section
        aria-labelledby={`${id}-account`}
        className={`${TEACHER_CARD} sm:flex-row sm:flex-wrap sm:items-end sm:justify-between`}
      >
        <div className="flex flex-col gap-4">
          <h2 id={`${id}-account`} className={TITLE}>
            {t.account}
          </h2>
          {name && (
            <p className="leading-6 text-ink">{fill(t.signedInAs, { name: isolate(name) })}</p>
          )}
        </div>
        <Button variant="secondary" onClick={() => setLeaving(true)}>
          {t.logOut}
        </Button>
      </section>

      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t.logOutTitle}
        closeLabel={t.close}
        actions={<Button onClick={logOut}>{t.logOut}</Button>}
      >
        <p>{t.logOutBody}</p>
      </Dialog>
    </>
  );
}

/** A card's H4 title. */
const TITLE = "text-lg leading-7 font-bold text-ink";

/** A card's title with its hint. */
function CardHeading({ id, title, hint }: { id: string; title: string; hint: string }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 id={id} className={TITLE}>
        {title}
      </h2>
      <p id={`${id}-hint`} className="text-sm leading-5 font-medium text-ink-muted">
        {hint}
      </p>
    </div>
  );
}

/** One choice of the settings. */
function RadioRow({
  name,
  label,
  lang,
  checked,
  busy = false,
  onChange,
}: {
  name: string;
  label: string;
  lang?: string;
  checked: boolean;
  busy?: boolean;
  onChange: () => void;
}) {
  // aria-disabled while it saves, so the focus stays on it
  return (
    <label className="inline-flex min-h-12 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
      <input
        type="radio"
        name={name}
        checked={checked}
        aria-disabled={busy || undefined}
        onChange={() => {
          if (!busy) onChange();
        }}
        className={[
          "grid size-6 shrink-0 cursor-pointer appearance-none place-items-center rounded-full border-2 border-control bg-surface",
          "before:size-3 before:scale-0 before:rounded-full before:bg-primary before:content-['']",
          "checked:border-primary checked:before:scale-100 motion-safe:before:transition-transform",
          "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
        ].join(" ")}
      />
      <span lang={lang}>{label}</span>
    </label>
  );
}
