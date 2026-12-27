import { AlertBanner, Button, SelectField, TextField, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, redirect, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { LOGOS } from "@/shared/utils/brand-logos";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { countryOptions } from "@/shared/utils/countries";
import { CheckIcon, CircleCheckIcon, ClockIcon } from "@/shared/components/dashboard-icons";
import { LanguagePill } from "@/shared/components/frame-look";
import { fill, isolate, zoneName } from "@/shared/utils/session-format";
import {
  ONBOARDING_STEPS,
  type OnboardingDraft,
  type OnboardingStep,
  checkAbout,
  checkTeaching,
  markOnboarded,
  onboardingDraft,
  onboardingFields,
} from "@/features/teacher/utils/onboarding";
import { syncTeacherZone } from "@/features/teacher/utils/teacher-zone";
import { isClean, toggleAges, toggleSubject } from "@/features/teacher/utils/profile-edit";
import { type TeacherSettings, getSettings } from "@/features/teacher/api/teacher-settings-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import {
  PROFILE_LIMITS,
  type TeacherProfile,
  getMyProfile,
  saveMyProfile,
} from "@/shared/api/teacher-profile";
import { areaRedirect } from "@/shared/session/area-access";
import { getSession } from "@/shared/session/session-store";
import { useTheme } from "@/shared/utils/theme";
import { OnboardingPlanets } from "@/features/teacher/components/onboarding-planets";
import { AgeChips, SubjectChips } from "@/features/teacher/components/profile-forms";

// The teacher's first setup (Figma "Teacher dashboard", 6 · Onboarding): four steps on their own
// page, with no sidebar: the logo and the language at the top, the steps, then one card. Desktop
// centres them on the page; phones start them under the top bar, with the buttons stacked.
// The time zone is the device's, saved before this page opens, and read only, as in Settings.

type Data = { profile: ApiResult<TeacherProfile>; settings: ApiResult<TeacherSettings> };

export async function loader({ params }: LoaderFunctionArgs): Promise<Data | Response> {
  const session = getSession();
  const target = areaRedirect("teacher", session);
  if (target) return redirect(`/${params.locale}/${target}`);
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  await syncTeacherZone(session.token);
  const [profile, settings] = await Promise.all([
    getMyProfile(session.token),
    getSettings(session.token),
  ]);
  return { profile, settings };
}

export function Component() {
  const data = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const [theme] = useTheme();
  const logo = LOGOS[theme][locale];
  const [step, setStep] = useState<OnboardingStep>("about");

  return (
    <div
      data-theme={theme === "dark" ? "dark" : undefined}
      className="relative flex min-h-dvh flex-col overflow-clip bg-background text-ink"
    >
      <PageTitle title={dict.teacher.onboarding.title} />
      <OnboardingPlanets />
      {/* The top bar: the logo, and the language at the far end. Over the page on desktop. */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-4 pt-2.5 lg:absolute lg:inset-x-0 lg:top-0 lg:px-8 lg:pt-4">
        <img
          src={logo.src}
          alt={dict.meta.title}
          width={logo.width}
          height={logo.height}
          className="h-8 w-auto"
        />
        <LanguagePill />
      </header>
      <main className="relative z-10 mx-auto flex w-full max-w-256 flex-1 flex-col gap-6 px-4 pt-4 pb-12 lg:justify-center lg:gap-7 lg:px-0 lg:py-24">
        {data.profile.ok && data.settings.ok ? (
          <Setup
            profile={data.profile.data}
            settings={data.settings.data}
            step={step}
            onStep={setStep}
          />
        ) : (
          <LoadFailed />
        )}
      </main>
    </div>
  );
}

function Setup({
  profile,
  settings,
  step,
  onStep,
}: {
  profile: TeacherProfile;
  settings: TeacherSettings;
  step: OnboardingStep;
  onStep: (step: OnboardingStep) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.onboarding;
  const problemText = dict.teacher.profile.problems;
  const id = useId();
  const [draft, setDraft] = useState<OnboardingDraft>(() => onboardingDraft(profile));
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  // A new step moves the focus to its title, so a screen reader starts there.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const about = checkAbout(draft);
  const teaching = checkTeaching(draft);
  const go = (next: OnboardingStep) => {
    setShown(false);
    onStep(next);
  };

  async function finish() {
    const session = getSession();
    if (saving || session.status !== "signed-in") return;
    setSaving(true);
    setFailed(false);
    const result = await saveMyProfile(session.token, onboardingFields(profile, draft));
    setSaving(false);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    markOnboarded(session.token);
    go("done");
  }

  const index = ONBOARDING_STEPS.indexOf(step);
  const title = (text: string, centred = false) => (
    <h1
      ref={heading}
      tabIndex={-1}
      className={`text-2xl leading-8 font-bold text-ink outline-none lg:text-[1.75rem] lg:leading-10 ${centred ? "text-center" : ""}`}
    >
      {text}
    </h1>
  );

  return (
    <>
      <Steps current={index} />
      <section
        aria-label={fill(t.stepOf, {
          step: String(index + 1),
          count: String(ONBOARDING_STEPS.length),
        })}
        className="flex flex-col gap-6 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] lg:p-8"
      >
        {step === "about" && (
          <>
            <Intro title={title(t.about.title)} body={t.about.body} />
            <TextField
              id={`${id}-name`}
              label={t.about.fullName}
              aria-required
              autoComplete="name"
              maxLength={PROFILE_LIMITS.name}
              value={draft.name}
              error={shown && about.name ? problemText[about.name] : undefined}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
            <SelectField
              id={`${id}-nationality`}
              label={t.about.nationality}
              options={[{ value: "", label: t.about.notSet }, ...countryOptions(locale)]}
              value={draft.nationality}
              onChange={(event) => setDraft({ ...draft, nationality: event.target.value })}
            />
            <Actions
              next={t.continue}
              onNext={() => (isClean(about) ? go("teaching") : setShown(true))}
            />
          </>
        )}

        {step === "teaching" && (
          <>
            <Intro title={title(t.teaching.title)} body={t.teaching.body} />
            <SubjectChips
              label={t.teaching.subjects}
              help={t.teaching.subjectsHint}
              error={shown && teaching.subjects ? t.teaching.pickSubject : undefined}
              chosen={draft.subjects}
              onToggle={(subject) =>
                setDraft({ ...draft, subjects: toggleSubject(draft.subjects, subject) })
              }
            />
            <AgeChips
              label={dict.teacher.profile.agesLabel}
              help={dict.teacher.profile.agesHelp}
              error={shown && teaching.ageBands ? problemText.chooseAges : undefined}
              chosen={draft.ageBands}
              onToggle={(band) =>
                setDraft({ ...draft, ageBands: toggleAges(draft.ageBands, band) })
              }
            />
            <TextField
              id={`${id}-years`}
              label={t.teaching.years}
              hint={t.teaching.yearsHint}
              inputMode="numeric"
              dir="ltr"
              maxLength={2}
              value={draft.years}
              error={
                shown && teaching.yearsOfExperience
                  ? problemText[teaching.yearsOfExperience]
                  : undefined
              }
              onChange={(event) => setDraft({ ...draft, years: event.target.value })}
            />
            <Actions
              next={t.continue}
              onBack={() => go("about")}
              onNext={() => (isClean(teaching) ? go("zone") : setShown(true))}
            />
          </>
        )}

        {step === "zone" && (
          <>
            <Intro title={title(t.zone.title)} body={t.zone.body} />
            <SelectField
              id={`${id}-zone`}
              label={t.zone.label}
              value={settings.timeZone}
              disabled
              options={[
                {
                  value: settings.timeZone,
                  label: zoneName(locale, dict.teacher.zone, settings.timeZone, new Date()),
                },
              ]}
            />
            <LocalTime timeZone={settings.timeZone} />
            {failed && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
            <Actions
              next={t.finish}
              busy={saving}
              onBack={() => go("teaching")}
              onNext={() => void finish()}
            />
          </>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center gap-4 py-2 text-center lg:py-0">
            <span className="grid size-18 place-items-center rounded-full bg-success-tint text-success">
              <CircleCheckIcon className="size-8" />
            </span>
            {title(t.done.title, true)}
            <p className="leading-6 text-ink-muted">{t.done.body}</p>
            <div className="flex w-full flex-col items-center gap-4 pt-2 lg:w-auto lg:flex-row lg:gap-6">
              <Link
                to={`/${locale}/teacher/availability`}
                className={buttonClasses("primary", "md", false) + " w-full lg:w-auto"}
              >
                {t.done.availability}
              </Link>
              <Link to={`/${locale}/teacher/profile`} className={buttonClasses("ghost")}>
                {t.done.profile}
              </Link>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/** The step's title and the line under it. */
function Intro({ title, body }: { title: ReactNode; body: string }) {
  return (
    <div className="flex flex-col gap-2">
      {title}
      <p className="leading-6 text-ink-muted">{body}</p>
    </div>
  );
}

/** Back at the start and the next step at the end; on phones the next step first, full width. */
function Actions({
  next,
  busy,
  onBack,
  onNext,
}: {
  next: string;
  busy?: boolean;
  onBack?: () => void;
  onNext: () => void;
}) {
  const { dict } = useI18n();
  return (
    <div className="flex flex-col-reverse gap-4 lg:flex-row lg:items-center lg:justify-between">
      {/* Step 1 has nothing before it: no Back. */}
      {onBack ? (
        <Button variant="ghost" onClick={onBack}>
          {dict.teacher.onboarding.back}
        </Button>
      ) : (
        <span aria-hidden="true" />
      )}
      <Button loading={busy} onClick={onNext} className="w-full lg:w-auto">
        {next}
      </Button>
    </div>
  );
}

/** The four steps: a circle each (a tick once done), joined by a line, with the name under it. */
function Steps({ current }: { current: number }) {
  const { dict } = useI18n();
  const t = dict.teacher.onboarding;
  return (
    <ol className="grid grid-cols-4">
      {ONBOARDING_STEPS.map((step, index) => {
        const done = index < current;
        const now = index === current;
        return (
          <li
            key={step}
            aria-current={now ? "step" : undefined}
            className="relative flex flex-col items-center gap-2"
          >
            {index > 0 && (
              <span
                aria-hidden="true"
                className={`absolute end-1/2 top-4 z-0 h-0.5 w-full -translate-y-1/2 ${
                  index <= current ? "bg-primary" : "bg-control/35"
                }`}
              />
            )}
            <span
              className={`relative z-10 grid size-8 place-items-center rounded-full text-sm leading-5 ${
                done
                  ? "bg-primary text-on-primary"
                  : now
                    ? "border-[3px] border-primary bg-surface text-primary"
                    : "border-2 border-control bg-surface text-ink-muted"
              }`}
            >
              {done ? <CheckIcon className="size-5" /> : index + 1}
            </span>
            <span
              className={`text-center leading-5 ${now ? "text-base font-bold text-ink" : "text-sm text-ink-muted"}`}
            >
              {t.steps[step]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Your local time now: 3:40 PM", in the time zone, kept current each minute. */
function LocalTime({ timeZone }: { timeZone: string }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.onboarding.zone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const time = new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : locale, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-secondary/60 p-4">
      <ClockIcon className="size-5 shrink-0 text-primary" />
      <div className="flex flex-col">
        <p className="text-sm leading-5 font-bold text-ink">
          {fill(t.now, { time: isolate(time) })}
        </p>
        <p className="text-xs leading-5 text-ink-muted">{t.nowHint}</p>
      </div>
    </div>
  );
}
