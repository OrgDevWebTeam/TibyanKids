import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  CONTENT_TYPES,
  type ContentType,
  EMPTY_MISSION,
  MISSING,
  type Missing,
  type MissionForm,
  draftProblems,
  missionProblems,
  saveMission,
  sendToReview,
  takeBack,
  asFamilyTask,
  asTask,
} from "@/features/content/utils/add-content";
import {
  EMPTY_PLANET,
  type Planet,
  type PlanetForm,
  type PlanetMissing,
  planetDraftProblems,
  planetProblems,
  savePlanet,
} from "@/features/content/utils/add-planet";
import { type OpenedDraft, loadDraft } from "@/features/content/utils/continue-draft";
import { MISSION_WORDS, PLANET_WORDS, useOneLanguage } from "@/features/content/utils/one-language";
import { FormSelect } from "@/features/content/components/form-parts";
import { LanguageNote, OneLanguage } from "@/features/content/components/form-languages";
import { MissionCards } from "@/features/content/components/mission-form";
import { StorySteps, useStoryBuilder } from "@/features/content/components/story-builder";
import { LessonParts } from "@/features/content/components/lesson-parts";
import { PlanetCard } from "@/features/content/components/planet-form";
import { PlanetDetails } from "@/features/content/components/planet-details";
import { QuranPlans } from "@/features/content/components/lesson-plans";
import { ArabicItems } from "@/features/content/components/arabic-items";
import { ReferenceRecitations } from "@/features/content/components/reference-recitations";
import { FixBanner } from "@/features/content/components/fix-banner";
import { useVideo } from "@/features/content/hooks/use-video";
import { PencilIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { zonedNow } from "@/shared/utils/weekly-time";

// Add content (tibyan v2, "content admin" · 16 · Add content, /admin/content/new): choose the type,
// then its form. "Save draft" keeps it; "Send to review" checks everything first and lists what is
// missing ("Fix 3 things"). Task (the mission), Family task, Faith and Manners have their forms. Story has the
// builder of Building a Story (story-builder.tsx). Quran and Arabic are not in the type menu: they
// open here from Planets Content (no design from Ola). Quran has each level's plan (lesson-plans.tsx)
// and under it the reciter's surahs to upload (reference-recitations.tsx); Arabic has the letters,
// words and sentences the content admin adds (arabic-items.tsx). They save on their own, so they have
// no buttons. Drafts' Continue editing opens a saved mission, Faith or Manners lesson here, its id in the link's state.

/** Card: radius/2xl on the page's lavender, 24px inside. */
const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";

type Saving = "idle" | "draft" | "review";

/** The planet of a Faith or Manners lesson, as the API's domain. */
const planetOf = (type: ContentType | null): Planet | null =>
  type === "faith" ? "faith" : type === "manners" ? "character" : null;

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

type Opening =
  { stage: "loading" } | { stage: "failed" } | { stage: "ready"; draft: OpenedDraft | null };

/** It could not be taken back from the reviewer: `failed` says why. */
const NOT_REOPENED = { ok: false } as const;

export function Component() {
  const { dict, locale } = useI18n();
  const state = useLocation().state as {
    type?: unknown;
    id?: unknown;
  } | null;
  const id = typeof state?.id === "string" ? state.id : null;
  const [opening, setOpening] = useState<Opening>(
    id ? { stage: "loading" } : { stage: "ready", draft: null },
  );

  useEffect(() => {
    const session = getSession();
    if (!id || session.status !== "signed-in") return;
    let live = true;
    void loadDraft(session.token, id).then((result) => {
      if (live)
        setOpening(result.ok ? { stage: "ready", draft: result.data } : { stage: "failed" });
    });
    return () => {
      live = false;
    };
  }, [id]);

  if (opening.stage === "ready") {
    // Planets Content opens it for a family task, or to edit the Quran or Arabic plan
    const start = (["family", "quran", "arabic"] as const).find((type) => type === state?.type);
    return <AddContent draft={opening.draft} start={start ?? null} />;
  }
  const t = dict.contentAdmin.add;
  return (
    <>
      <PageTitle title={t.title} />
      <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.title}</h1>
      {opening.stage === "failed" ? (
        <AlertBanner
          tone="danger"
          action={
            <Link
              to={`/${locale}/admin/drafts`}
              className={`rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] ${FOCUS_RING}`}
            >
              {dict.contentAdmin.drafts.title}
            </Link>
          }
        >
          {dict.contentAdmin.drafts.loadFailed}
        </AlertBanner>
      ) : (
        <section aria-busy="true" className={CARD}>
          <Skeleton className="h-3 w-40 rounded-full" />
          <Skeleton className="h-16 w-full rounded-control" />
        </section>
      )}
    </>
  );
}

function AddContent({ draft, start }: { draft: OpenedDraft | null; start: ContentType | null }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const navigate = useNavigate();
  // Read the plans again once a surah or an Arabic item can be chosen in them
  const [plansKey, setPlansKey] = useState(0);
  const [type, setType] = useState<ContentType | null>(
    draft?.kind === "task"
      ? draft.form.planet === "family"
        ? "family"
        : "task"
      : draft?.kind === "planet"
        ? draft.planet === "faith"
          ? "faith"
          : "manners"
        : start,
  );
  const [form, setForm] = useState<MissionForm>(
    draft?.kind === "task"
      ? draft.form
      : start === "family"
        ? asFamilyTask(EMPTY_MISSION)
        : EMPTY_MISSION,
  );
  const [lesson, setLesson] = useState<PlanetForm>(
    draft?.kind === "planet" ? draft.form : EMPTY_PLANET,
  );
  const [shown, setShown] = useState<(Missing | PlanetMissing)[]>([]);
  const [banner, setBanner] = useState(false);
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [savedAt, setSavedAt] = useState<string | null>(draft?.savedAt ?? null);
  const [saving, setSaving] = useState<Saving>("idle");
  const [failed, setFailed] = useState<"save" | "published" | null>(null);
  // What waits for the reviewer is taken back with the first change that is saved
  const [waiting, setWaiting] = useState(draft?.waiting ?? false);
  const top = useRef<HTMLDivElement>(null);
  const story = useStoryBuilder(top);
  const missionWords = useOneLanguage(locale, MISSION_WORDS, form, setForm);
  const lessonWords = useOneLanguage(locale, PLANET_WORDS, lesson, setLesson);

  const mission = type === "task" || type === "family";
  const planet = planetOf(type);
  const isStory = type === "story";
  // Quran and Arabic plan the lessons of each level: each card saves on its own
  const isPlan = type === "quran" || type === "arabic";
  const set = (patch: Partial<MissionForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0)
      setShown(missionWords.check(next, missionProblems).filter((key) => shown.includes(key)));
  };
  const setPlanet = (patch: Partial<PlanetForm>) => {
    const next = { ...lesson, ...patch };
    setLesson(next);
    if (shown.length > 0 && planet)
      setShown(lessonProblems(next, planet).filter((key) => shown.includes(key)));
  };

  function lessonProblems(next: PlanetForm, on: Planet) {
    return lessonWords.check(next, (whole) => planetProblems(whole, on, videoNotReady));
  }

  /** Takes the content back from the reviewer first; false when it could not be. */
  async function reopened(token: string) {
    if (!waiting || !id) return true;
    const back = await takeBack(token, id);
    if (back.ok) setWaiting(false);
    else setFailed(back.error.status === 409 ? "published" : "save");
    return back.ok;
  }

  /**
   * Saves the draft of whichever form is open, once its other language is written. Only then is it
   * taken back from the reviewer, so a failed translation leaves it in review.
   */
  async function saveDraft(token: string) {
    if (planet) {
      const whole = await lessonWords.complete(token, lesson);
      if (!whole.ok) return whole;
      return (await reopened(token)) ? savePlanet(token, whole.form, planet, id) : NOT_REOPENED;
    }
    const whole = await missionWords.complete(token, form);
    if (!whole.ok) return whole;
    return (await reopened(token)) ? saveMission(token, whole.form, id) : NOT_REOPENED;
  }

  // The video belongs to a saved lesson: save the draft first
  const media = useVideo(
    id,
    async () => {
      const session = getSession();
      if (session.status !== "signed-in" || !planet) return { error: "uploadFailed" };
      if (id) return (await reopened(session.token)) ? { id } : { error: "uploadFailed" };
      if (lessonWords.check(lesson, planetDraftProblems).length > 0) return { error: "needsTitle" };
      const saved = await saveDraft(session.token);
      if (!saved.ok)
        return { error: "both" in saved && saved.both ? "needsTitle" : "uploadFailed" };
      setId(saved.data.id);
      setSavedAt(saved.data.savedAt);
      return { id: saved.data.id };
    },
    draft?.kind === "planet" ? draft.video : null,
  );
  const videoNotReady = media.busy;

  async function save(next: "draft" | "review") {
    if (isStory && next === "draft") return void story.save();
    // A story goes from a complete Preview, with its missions (Building a Story, 233-244079)
    if (isStory) {
      if (await story.send()) void navigate(`/${locale}/admin/content`);
      return;
    }
    const problems = planet
      ? next === "review"
        ? lessonProblems(lesson, planet)
        : lessonWords.check(lesson, planetDraftProblems)
      : missionWords.check(form, next === "review" ? missionProblems : draftProblems);
    setShown(problems);
    setBanner(next === "review" && problems.length > 0);
    setFailed(null);
    if (problems.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(next);
    const saved = await saveDraft(session.token);
    if (saved.ok) {
      setId(saved.data.id);
      setSavedAt(saved.data.savedAt);
      if (next === "review" && (await sendToReview(session.token, saved.data.id)).ok) {
        void navigate(`/${locale}/admin/content`);
        return;
      }
    }
    setSaving("idle");
    if (("both" in saved && saved.both) || saved === NOT_REOPENED)
      top.current?.scrollIntoView({ block: "start" });
    else if (!saved.ok || next === "review") setFailed("save");
  }

  const ready = mission || planet !== null || isStory;
  const language = isStory ? story.language : planet ? lessonWords : missionWords;
  const busy = saving !== "idle" || story.saving;
  const saved = isStory ? story.savedAt : savedAt;
  const actions = (
    <>
      <Button
        variant="secondary"
        disabled={!ready || busy}
        aria-busy={saving === "draft" || story.saving}
        onClick={() => void save("draft")}
      >
        {t.saveDraft}
      </Button>
      <Button
        disabled={!ready || (isStory && !story.canSend) || busy}
        aria-busy={saving === "review" || story.sending}
        onClick={() => void save("review")}
      >
        {t.sendToReview}
      </Button>
    </>
  );
  // Quran and Arabic are part of their planet on Planets Content: the page is named after it and leads back to it
  const planets = dict.contentAdmin.planets;
  const page = isPlan
    ? {
        title: planets.names[type],
        subtitle: t.typeHints[type],
        crumb: type === "quran" ? planets.editPlan : planets.addArabic,
        from: planets.title,
        back: `planets-content?open=${type}`,
      }
    : {
        title: t.title,
        subtitle: t.subtitle,
        crumb: t.crumb,
        from: dict.contentAdmin.pages.content,
        back: "content",
      };
  const today = zonedNow(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone).today;

  return (
    <>
      <PageTitle title={page.title} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <nav aria-label={dict.contentAdmin.pagesLabel}>
            <ol className="flex items-center gap-1.5 text-[13px] leading-5 font-medium text-ink-muted">
              <li>
                <Link
                  to={`/${locale}/admin/${page.back}`}
                  className={`rounded-sm hover:text-ink ${FOCUS_RING}`}
                >
                  {page.from}
                </Link>
              </li>
              <li aria-hidden="true">{CRUMB_SIGN}</li>
              <li aria-current="page">{page.crumb}</li>
            </ol>
          </nav>
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{page.title}</h1>
          {saved ? (
            <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
                <PencilIcon className="size-3.5" />
                {waiting ? dict.contentAdmin.content.statuses.pending : t.draft}
              </span>
              {(isStory ? t.story.autosaved : t.savedAt).replace(
                "{time}",
                formatDate(locale, new Date(saved), { hour: "2-digit", minute: "2-digit" }),
              )}
            </p>
          ) : (
            <p className="text-[13px] leading-5 font-medium text-ink-muted">{page.subtitle}</p>
          )}
        </header>
        {!isPlan && <div className="hidden gap-3 md:flex">{actions}</div>}
      </div>

      {banner && <FixBanner shown={shown} one={language.one} family={type === "family"} />}
      {(isStory ? story.failed : failed) && (
        <AlertBanner tone="danger">
          {!isStory && failed === "published" ? t.alreadyPublished : t.failed}
        </AlertBanner>
      )}
      {waiting && <AlertBanner tone="info">{t.waitingNote}</AlertBanner>}

      {!isPlan && (
        <section className={CARD}>
          <FormSelect
            label={t.typeLabel}
            placeholder={t.typePlaceholder}
            value={type}
            options={CONTENT_TYPES.map((value) => ({
              value,
              label: dict.contentAdmin.content.kinds[value],
            }))}
            onChange={(next) => {
              setType(next);
              // The words stay; only a task the child does has a planet
              if (next === "family") setForm(asFamilyTask);
              if (next === "task") setForm(asTask);
              setShown([]);
              setBanner(false);
            }}
            // Once saved, the type cannot change
            disabled={id !== null || story.ids.story !== null}
            hint={type ? t.typeHints[type] : undefined}
          />
        </section>
      )}

      {ready && <LanguageNote why={language.why} />}
      <OneLanguage value={language.one}>
        {mission && (
          <MissionCards
            form={form}
            set={set}
            shown={shown.filter((key): key is Missing =>
              (MISSING as readonly string[]).includes(key),
            )}
            today={today}
          />
        )}
        {planet && (
          <>
            <PlanetDetails form={lesson} set={setPlanet} shown={shown} />
            <PlanetCard planet={planet} form={lesson} set={setPlanet} shown={shown} />
            <LessonParts
              form={lesson}
              set={setPlanet}
              shown={shown}
              media={media}
              onVideo={() => setShown((now) => now.filter((key) => key !== "video"))}
            />
          </>
        )}
        {isStory && <StorySteps builder={story} today={today} />}
      </OneLanguage>
      {type === "quran" && (
        <>
          <QuranPlans key={plansKey} />
          <ReferenceRecitations onSurahReady={() => setPlansKey((key) => key + 1)} />
        </>
      )}
      {type === "arabic" && <ArabicItems />}
      {/* On phones the design puts them under the form */}
      {!isPlan && <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>}
    </>
  );
}
