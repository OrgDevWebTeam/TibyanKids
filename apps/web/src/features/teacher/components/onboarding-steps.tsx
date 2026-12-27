import type {
  TeachingProblems,
  OnboardingDraft,
  OnboardingStep,
} from "@/features/teacher/utils/onboarding";
import {
  type Problem,
  isClean,
  toggleAges,
  toggleSubject,
} from "@/features/teacher/utils/profile-edit";
import { type Dispatch, type SetStateAction, type ReactNode, useEffect, useState } from "react";
import { AlertBanner, Button, SelectField, TextField } from "@tibyan/ui";
import { countryOptions } from "@/shared/utils/countries";
import { ClockIcon } from "@/shared/components/dashboard-icons";
import { fill, isolate, zoneName } from "@/shared/utils/session-format";
import type { TeacherSettings } from "@/features/teacher/api/teacher-settings-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { PROFILE_LIMITS } from "@/shared/api/teacher-profile";
import { AgeChips, SubjectChips } from "@/features/teacher/components/profile-forms";

type AboutStepProps = {
  title: (text: string, centred?: boolean) => ReactNode;
  id: string;
  draft: OnboardingDraft;
  shown: boolean;
  about: Partial<Record<"name" | "ageBands" | "yearsOfExperience", Problem>>;
  setDraft: Dispatch<SetStateAction<OnboardingDraft>>;
  go: (next: OnboardingStep) => void;
  setShown: Dispatch<SetStateAction<boolean>>;
};

/** The teacher's name and words about themself. */
export function AboutStep({
  title,
  id,
  draft,
  shown,
  about,
  setDraft,
  go,
  setShown,
}: AboutStepProps) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.onboarding;
  const problemText = dict.teacher.profile.problems;
  return (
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
  );
}

type TeachingStepProps = {
  title: (text: string, centred?: boolean) => ReactNode;
  shown: boolean;
  teaching: TeachingProblems;
  draft: OnboardingDraft;
  setDraft: Dispatch<SetStateAction<OnboardingDraft>>;
  id: string;
  go: (next: OnboardingStep) => void;
  setShown: Dispatch<SetStateAction<boolean>>;
};

/** What the teacher teaches, and to whom. */
export function TeachingStep({
  title,
  shown,
  teaching,
  draft,
  setDraft,
  id,
  go,
  setShown,
}: TeachingStepProps) {
  const { dict } = useI18n();
  const t = dict.teacher.onboarding;
  const problemText = dict.teacher.profile.problems;
  return (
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
        onToggle={(band) => setDraft({ ...draft, ageBands: toggleAges(draft.ageBands, band) })}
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
          shown && teaching.yearsOfExperience ? problemText[teaching.yearsOfExperience] : undefined
        }
        onChange={(event) => setDraft({ ...draft, years: event.target.value })}
      />
      <Actions
        next={t.continue}
        onBack={() => go("about")}
        onNext={() => (isClean(teaching) ? go("zone") : setShown(true))}
      />
    </>
  );
}

type ZoneStepProps = {
  title: (text: string, centred?: boolean) => ReactNode;
  id: string;
  settings: TeacherSettings;
  failed: boolean;
  saving: boolean;
  go: (next: OnboardingStep) => void;
  finish: () => Promise<void>;
};

/** The teacher's time zone. */
export function ZoneStep({ title, id, settings, failed, saving, go, finish }: ZoneStepProps) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.onboarding;
  return (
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
