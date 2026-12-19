import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  AGE_BANDS,
  COMPETENCIES,
  CONTENT_TYPES,
  type ContentType,
  EMPTY_MISSION,
  type Missing,
  type MissionForm,
  draftProblems,
  missionProblems,
  saveMission,
  sendToReview,
} from "@/features/content-admin/add-content";
import {
  EMPTY_PLANET,
  type Planet,
  type PlanetForm,
  type PlanetMissing,
  planetDraftProblems,
  planetProblems,
  savePlanet,
  uploadVideo,
  videoOf,
  videoProblem,
} from "@/features/content-admin/add-planet";
import {
  EMPTY_STORY,
  NO_STORY_IDS,
  type StoryForm,
  type StoryIds,
  type StoryMissing,
  type StoryStep,
  saveStory,
  storyDraftProblems,
} from "@/features/content-admin/add-story";
import { DateField, FormSelect, LanguageFrame, Switch, sidesFor } from "./form-parts";
import { StoryStepOne, StoryStepThree, StoryStepper } from "./story-form";
import { Challenges, PlanetCard, PlanetDetails } from "./planet-form";
import { VideoCard, type VideoError, type VideoState } from "./video-card";
import { PencilIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatDate, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { zonedNow } from "@/features/sessions/weekly-time";

// Add content (tibyan v2, "content admin" · 16 · Add content, /admin/content/new): choose the type,
// then its form. "Save draft" keeps it; "Send to review" checks everything first and lists what is
// missing ("Fix 3 things"). Task (the mission), Faith and Manners have their forms. Story has steps 1
// and 3 of its five and is kept as a draft until Ola draws the rest; Quran and Arabic wait for theirs.

/** Card: radius/2xl on the page's lavender, 24px inside. */
const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";

type Saving = "idle" | "draft" | "review";

/** The planet of a Faith or Manners lesson, as the API's domain. */
const planetOf = (type: ContentType | null): Planet | null =>
  type === "faith" ? "faith" : type === "manners" ? "character" : null;

/** An AVI or MKV is made ready on the server; the browser may not play it before. */
const CONVERTED = /\.(avi|mkv)$/i;
/** How often a video being made ready is asked about. */
const VIDEO_POLL_MS = 5000;

/** How long to wait for the preview to say the video's length before sending it without. */
const LENGTH_WAIT_MS = 3000;

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const navigate = useNavigate();
  const [type, setType] = useState<ContentType | null>(null);
  const [form, setForm] = useState<MissionForm>(EMPTY_MISSION);
  const [lesson, setLesson] = useState<PlanetForm>(EMPTY_PLANET);
  const [video, setVideo] = useState<VideoState>({ stage: "empty" });
  const [videoError, setVideoError] = useState<VideoError | null>(null);
  const [story, setStory] = useState<StoryForm>(EMPTY_STORY);
  const [step, setStep] = useState<StoryStep>("story");
  const [storyIds, setStoryIds] = useState<StoryIds>(NO_STORY_IDS);
  const [shown, setShown] = useState<(Missing | PlanetMissing | StoryMissing)[]>([]);
  const [banner, setBanner] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState<Saving>("idle");
  const [failed, setFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // The preview tells the video's length once it has read it (VideoCard's onLength)
  const lengthRead = useRef<((seconds: number | null) => void) | null>(null);

  const mission = type === "task";
  const planet = planetOf(type);
  const isStory = type === "story";
  const videoNotReady =
    video.stage === "uploading" || (video.stage === "saved" && video.video.status !== "ready");
  const set = (patch: Partial<MissionForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0) setShown(missionProblems(next).filter((key) => shown.includes(key)));
  };
  const setPlanet = (patch: Partial<PlanetForm>) => {
    const next = { ...lesson, ...patch };
    setLesson(next);
    if (shown.length > 0 && planet)
      setShown(planetProblems(next, planet, videoNotReady).filter((key) => shown.includes(key)));
  };
  const changeStory = (patch: Partial<StoryForm>) => {
    const next = { ...story, ...patch };
    setStory(next);
    if (shown.length > 0)
      setShown(storyDraftProblems(next, step).filter((key) => shown.includes(key)));
  };
  const errorOf = (key: Missing, text: string) => (shown.includes(key) ? text : undefined);

  // The preview is the author's own file: let it go when it is replaced or the page closes
  const preview = video.stage === "empty" ? null : video.preview;
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  // An AVI or MKV is made ready on the server: ask how it is going until it is done
  const processing = video.stage === "saved" && video.video.status === "processing";
  useEffect(() => {
    if (!processing || !id) return;
    const timer = window.setInterval(() => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      void videoOf(session.token, id).then((result) => {
        if (result.ok && result.data && result.data.status !== "processing") {
          const done = result.data;
          setVideo((now) => (now.stage === "saved" ? { ...now, video: done } : now));
        }
      });
    }, VIDEO_POLL_MS);
    return () => window.clearInterval(timer);
  }, [processing, id]);

  /** Saves the draft of whichever form is open. */
  function saveDraft(token: string) {
    if (planet) return savePlanet(token, lesson, planet, id);
    return saveMission(token, form, id);
  }

  async function pickVideo(file: File) {
    setVideoError(null);
    const problem = videoProblem(file);
    if (problem) return setVideoError(problem);
    const session = getSession();
    if (session.status !== "signed-in" || !(planet || isStory)) return;
    // The video belongs to a saved lesson or story: save the draft first
    let lessonId = id;
    if (!lessonId) {
      if (planet) {
        if (planetDraftProblems(lesson).length > 0) return setVideoError("needsTitle");
        const saved = await savePlanet(session.token, lesson, planet, null);
        if (!saved.ok) return setVideoError("uploadFailed");
        lessonId = saved.data.id;
        setSavedAt(saved.data.savedAt);
      } else {
        if (storyDraftProblems(story, "story").length > 0) return setVideoError("needsTitle");
        const saved = await saveStory(session.token, story, "story", storyIds);
        if (!saved.ok || !saved.data.ids.story) return setVideoError("uploadFailed");
        lessonId = saved.data.ids.story;
        setStoryIds(saved.data.ids);
        setSavedAt(saved.data.savedAt);
      }
      setId(lessonId);
    }
    const url = URL.createObjectURL(file);
    const playable = !CONVERTED.test(file.name);
    const before = video;
    // The preview reads the length from the author's own file; an AVI or MKV is not shown
    const length = new Promise<number | null>((resolve) => {
      lengthRead.current = resolve;
      window.setTimeout(() => resolve(null), playable ? LENGTH_WAIT_MS : 0);
    });
    setVideo({ stage: "uploading", fileName: file.name, preview: playable ? url : null });
    if (!playable) URL.revokeObjectURL(url);
    const seconds = await length;
    lengthRead.current = null;
    const sent = await uploadVideo(session.token, lessonId, file, seconds);
    if (sent.ok) {
      setVideo({ stage: "saved", video: sent.data, preview: playable ? url : null });
      setShown((now) => now.filter((key) => key !== "video"));
      return;
    }
    if (playable) URL.revokeObjectURL(url);
    // The old preview was let go when this one began: keep the old video, without it
    setVideo(before.stage === "saved" ? { ...before, preview: null } : { stage: "empty" });
    const status = sent.error.status;
    setVideoError(
      status === 413
        ? "tooBig"
        : status === 415
          ? CONVERTED.test(file.name)
            ? "noConvert"
            : "wrongKind"
          : "uploadFailed",
    );
  }

  /** Keeps the story as a draft at this step, then opens the next one (Ola's "autosaved"). */
  async function saveStoryStep(next: StoryStep = step) {
    // Going back keeps only the story, so a half-written mission does not hold it up
    const at = next === "story" ? "story" : step;
    const problems = storyDraftProblems(story, at);
    setShown(problems);
    setFailed(false);
    if (problems.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving("draft");
    const saved = await saveStory(session.token, story, at, storyIds);
    setSaving("idle");
    if (!saved.ok) return setFailed(true);
    setStoryIds(saved.data.ids);
    setId(saved.data.ids.story);
    setSavedAt(saved.data.savedAt);
    if (next !== step) {
      setStep(next);
      top.current?.scrollIntoView({ block: "start" });
    }
  }

  async function save(next: "draft" | "review") {
    if (isStory) return saveStoryStep();
    const problems = planet
      ? next === "review"
        ? planetProblems(lesson, planet, videoNotReady)
        : planetDraftProblems(lesson)
      : next === "review"
        ? missionProblems(form)
        : draftProblems(form);
    setShown(problems);
    setBanner(next === "review" && problems.length > 0);
    setFailed(false);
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
    if (!saved.ok || next === "review") setFailed(true);
  }

  // Ola's list of what is missing: "Arabic title, planet, and day and date."
  const names = shown.flatMap((key) => (key in t.missing ? [t.missing[key as Missing]] : []));
  const listed =
    names.length > 1
      ? locale === "ar"
        ? `${names[0]}، ${names
            .slice(1)
            .map((name) => `${t.and}${name}`)
            .join("، ")}.`
        : `${names.slice(0, -1).join(", ")}, ${t.and} ${names.at(-1)}.`
      : `${names[0] ?? ""}.`;
  const capital = locale === "en" ? listed.charAt(0).toUpperCase() + listed.slice(1) : listed;
  const ready = mission || planet !== null || isStory;
  const actions = (
    <>
      <Button
        variant="secondary"
        disabled={!ready || saving !== "idle"}
        aria-busy={saving === "draft"}
        onClick={() => void save("draft")}
      >
        {t.saveDraft}
      </Button>
      <Button
        // A story goes to review once Ola's Challenge, Outcomes and Preview steps are built
        disabled={!ready || isStory || saving !== "idle"}
        aria-busy={saving === "review"}
        onClick={() => void save("review")}
      >
        {t.sendToReview}
      </Button>
    </>
  );
  const today = zonedNow(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone).today;

  return (
    <>
      <PageTitle title={t.title} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <nav aria-label={dict.contentAdmin.pagesLabel}>
            <ol className="flex items-center gap-1.5 text-[13px] leading-5 font-medium text-ink-muted">
              <li>
                <Link
                  to={`/${locale}/admin/content`}
                  className={`rounded-sm hover:text-ink ${FOCUS_RING}`}
                >
                  {dict.contentAdmin.pages.content}
                </Link>
              </li>
              <li aria-hidden="true">{CRUMB_SIGN}</li>
              <li aria-current="page">{t.crumb}</li>
            </ol>
          </nav>
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.title}</h1>
          {savedAt ? (
            <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
                <PencilIcon className="size-3.5" />
                {t.draft}
              </span>
              {(isStory ? t.story.autosaved : t.savedAt).replace(
                "{time}",
                formatDate(locale, new Date(savedAt), { hour: "2-digit", minute: "2-digit" }),
              )}
            </p>
          ) : (
            <p className="text-[13px] leading-5 font-medium text-ink-muted">{t.subtitle}</p>
          )}
        </header>
        <div className="hidden gap-3 md:flex">{actions}</div>
      </div>

      {banner && shown.length > 0 && (
        <AlertBanner tone="danger" title={plural(locale, shown.length, t.fixTitle)}>
          {capital}
        </AlertBanner>
      )}
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}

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
            setShown([]);
            setBanner(false);
          }}
          // Once saved, the type cannot change
          disabled={id !== null}
          hint={type ? t.typeHints[type] : undefined}
        />
      </section>

      {mission && (
        <>
          <section className={CARD} aria-labelledby="mission-details">
            <div className="flex flex-col gap-1">
              <h2 id="mission-details" className="text-xl leading-7 font-bold text-ink">
                {t.details}
              </h2>
              <p className={SUBTITLE}>{t.detailsSub}</p>
            </div>
            {/* English stays on the left in Arabic too, as in the design */}
            <div className="grid gap-4 md:grid-cols-2">
              {sidesFor(locale).map((lang) =>
                lang === "en" ? (
                  <LanguagePanel
                    key={lang}
                    lang="en"
                    title={form.title}
                    task={form.taskText}
                    onTitle={(title) => set({ title })}
                    onTask={(taskText) => set({ taskText })}
                    titleError={shown.includes("title")}
                    taskError={shown.includes("taskText")}
                  />
                ) : (
                  <LanguagePanel
                    key={lang}
                    lang="ar"
                    title={form.arabicTitle}
                    task={form.arabicTask}
                    onTitle={(arabicTitle) => set({ arabicTitle })}
                    onTask={(arabicTask) => set({ arabicTask })}
                    titleError={shown.includes("arabicTitle")}
                    taskError={shown.includes("arabicTask")}
                  />
                ),
              )}
            </div>
          </section>

          <section className={CARD} aria-labelledby="mission-placing">
            <h2 id="mission-placing" className="text-xl leading-7 font-bold text-ink">
              {t.placing}
            </h2>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 leading-6 font-bold text-ink">{t.competencies}</legend>
              <div className="flex flex-wrap gap-2">
                {COMPETENCIES.map((item) => {
                  const on = form.competencies.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          competencies: on
                            ? form.competencies.filter((other) => other !== item)
                            : [...form.competencies, item],
                        })
                      }
                      className={`min-h-14 rounded-full border-2 px-4 leading-6 font-bold ${FOCUS_RING} ${
                        on
                          ? "border-primary bg-secondary text-on-secondary"
                          : "border-control bg-surface text-ink hover:border-control-hover"
                      }`}
                    >
                      {dict.contentAdmin.content.pillars[item]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-4 md:grid-cols-2">
              <FormSelect
                label={t.age}
                value={form.age}
                options={AGE_BANDS.map((value) => ({ value, label: value.replace("-", "–") }))}
                onChange={(age) => set({ age })}
                hint={t.ageHint}
              />
              <FormSelect
                label={t.planet}
                placeholder={t.planetPlaceholder}
                value={form.planet}
                options={COMPETENCIES.map((value) => ({
                  value,
                  label: dict.contentAdmin.content.pillars[value],
                }))}
                onChange={(planet) => set({ planet })}
                hint={t.planetHint}
                error={errorOf("planet", t.planetError)}
              />
            </div>
          </section>

          <section className={`${CARD} md:gap-6`} aria-labelledby="mission-schedule">
            <div className="flex flex-col gap-1">
              <h2 id="mission-schedule" className="text-xl leading-7 font-bold text-ink">
                {t.schedule}
              </h2>
              <p className={SUBTITLE}>{form.daily ? t.dailyOn : t.dailyOff}</p>
            </div>
            <Switch label={t.daily} checked={form.daily} onChange={(daily) => set({ daily })} />
            <DateField
              locale={locale}
              label={form.daily ? t.startDate : t.dayDate}
              value={form.date}
              today={today}
              onChange={(date) => set({ date })}
              hint={form.daily ? t.startHint : t.dayHint}
              error={errorOf("date", t.dateError)}
              labels={t}
            />
          </section>
        </>
      )}
      {planet && (
        <>
          <PlanetDetails planet={planet} form={lesson} set={setPlanet} shown={shown} />
          <PlanetCard planet={planet} form={lesson} set={setPlanet} shown={shown} />
          <VideoCard
            state={video}
            error={videoError}
            onPick={(file) => void pickVideo(file)}
            onLength={(seconds) => lengthRead.current?.(seconds)}
          />
          <Challenges planet={planet} form={lesson} set={setPlanet} shown={shown} />
        </>
      )}
      {isStory && (
        <>
          <StoryStepper
            step={step}
            done={storyIds.mission ? ["story", "mission"] : storyIds.story ? ["story"] : []}
            onStep={(next) => void saveStoryStep(next)}
          />
          {step === "story" ? (
            <StoryStepOne
              form={story}
              set={changeStory}
              shown={shown as StoryMissing[]}
              video={
                <VideoCard
                  state={video}
                  error={videoError}
                  onPick={(file) => void pickVideo(file)}
                  onLength={(seconds) => lengthRead.current?.(seconds)}
                  title={t.story.video}
                  dropText={t.story.drop}
                  inside
                />
              }
            />
          ) : (
            <StoryStepThree
              form={story}
              set={changeStory}
              shown={shown as StoryMissing[]}
              today={today}
            />
          )}
          <div className="flex items-center gap-3">
            {step === "mission" && (
              <Button variant="ghost" onClick={() => void saveStoryStep("story")}>
                {t.story.back}
              </Button>
            )}
            <Button
              className="ms-auto"
              disabled={step === "mission" || saving !== "idle"}
              aria-busy={saving === "draft"}
              onClick={() => void saveStoryStep("mission")}
            >
              {t.story.next.replace(
                "{step}",
                t.story.steps[step === "story" ? "mission" : "outcomes"],
              )}
            </Button>
          </div>
        </>
      )}
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}

/**
 * One language of the mission (Aa English · ع العربية). Its labels are always in its own language,
 * whatever the app's language, as in the design; the Arabic one is written right to left.
 */
function LanguagePanel({
  lang,
  title,
  task,
  onTitle,
  onTask,
  titleError,
  taskError,
}: {
  lang: "en" | "ar";
  title: string;
  task: string;
  onTitle: (value: string) => void;
  onTask: (value: string) => void;
  titleError: boolean;
  taskError: boolean;
}) {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.panels[lang];
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <LanguageFrame lang={lang} labels={p}>
      <TextField
        id={`mission-title-${lang}`}
        label={p.missionTitle}
        value={title}
        dir={dir}
        maxLength={200}
        onChange={(event) => onTitle(event.target.value)}
        error={titleError ? p.titleError : undefined}
        className="min-h-16!"
      />
      <TextField
        id={`mission-task-${lang}`}
        label={p.task}
        value={task}
        dir={dir}
        maxLength={500}
        onChange={(event) => onTask(event.target.value)}
        hint={taskError ? undefined : p.taskHint}
        error={taskError ? p.taskError : undefined}
        className="min-h-16!"
      />
    </LanguageFrame>
  );
}
