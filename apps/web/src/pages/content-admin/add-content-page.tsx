import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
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
} from "@/features/content-admin/add-content";
import {
  EMPTY_PLANET,
  type Planet,
  type PlanetForm,
  type PlanetMissing,
  planetDraftProblems,
  planetProblems,
  savePlanet,
} from "@/features/content-admin/add-planet";
import { type OpenedDraft, loadDraft } from "@/features/content-admin/continue-draft";
import { FormSelect } from "./form-parts";
import { MissionCards } from "./mission-form";
import { StorySteps, useStoryBuilder } from "./story-builder";
import { Challenges, PlanetCard, PlanetDetails } from "./planet-form";
import { VideoCard } from "./video-card";
import { ArabicPlans, QuranPlans } from "./lesson-plans";
import { FixBanner } from "./fix-banner";
import { useVideo } from "./use-video";
import { PencilIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { zonedNow } from "@/features/sessions/weekly-time";

// Add content (tibyan v2, "content admin" · 16 · Add content, /admin/content/new): choose the type,
// then its form. "Save draft" keeps it; "Send to review" checks everything first and lists what is
// missing ("Fix 3 things"). Task (the mission), Faith and Manners have their forms. Story has the
// builder of Building a Story (story-builder.tsx). Quran and Arabic plan each level's lessons
// (lesson-plans.tsx; no design from Ola), which save on their own, so they have no buttons. Drafts'
// Continue editing opens a saved mission, Faith or Manners lesson here, its id in the link's state.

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

export function Component() {
  const { dict, locale } = useI18n();
  const state = useLocation().state as { type?: unknown; id?: unknown } | null;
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
    // Missions' "Add mission" opens it with Task picked
    return <AddContent draft={opening.draft} task={state?.type === "task"} />;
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

function AddContent({ draft, task }: { draft: OpenedDraft | null; task: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const navigate = useNavigate();
  const [type, setType] = useState<ContentType | null>(
    draft?.kind === "task" || task
      ? "task"
      : draft?.kind === "planet"
        ? draft.planet === "faith"
          ? "faith"
          : "manners"
        : null,
  );
  const [form, setForm] = useState<MissionForm>(
    draft?.kind === "task" ? draft.form : EMPTY_MISSION,
  );
  const [lesson, setLesson] = useState<PlanetForm>(
    draft?.kind === "planet" ? draft.form : EMPTY_PLANET,
  );
  const [shown, setShown] = useState<(Missing | PlanetMissing)[]>([]);
  const [banner, setBanner] = useState(false);
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [savedAt, setSavedAt] = useState<string | null>(draft?.savedAt ?? null);
  const [saving, setSaving] = useState<Saving>("idle");
  const [failed, setFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const story = useStoryBuilder(top);

  const mission = type === "task";
  const planet = planetOf(type);
  const isStory = type === "story";
  // Quran and Arabic plan the lessons of each level: each card saves on its own
  const isPlan = type === "quran" || type === "arabic";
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

  /** Saves the draft of whichever form is open. */
  function saveDraft(token: string) {
    if (planet) return savePlanet(token, lesson, planet, id);
    return saveMission(token, form, id);
  }

  // The video belongs to a saved lesson: save the draft first
  const media = useVideo(
    id,
    async () => {
      if (id) return { id };
      const session = getSession();
      if (session.status !== "signed-in" || !planet) return { error: "uploadFailed" };
      if (planetDraftProblems(lesson).length > 0) return { error: "needsTitle" };
      const saved = await savePlanet(session.token, lesson, planet, null);
      if (!saved.ok) return { error: "uploadFailed" };
      setId(saved.data.id);
      setSavedAt(saved.data.savedAt);
      return { id: saved.data.id };
    },
    draft?.kind === "planet" ? draft.video : null,
  );
  const videoNotReady = media.busy;

  async function pickVideo(file: File) {
    if (!planet) return;
    if (await media.pick(file)) setShown((now) => now.filter((key) => key !== "video"));
  }

  async function save(next: "draft" | "review") {
    if (isStory && next === "draft") return void story.save();
    // A story goes from a complete Preview, with its missions (Building a Story, 233-244079)
    if (isStory) {
      if (await story.send()) void navigate(`/${locale}/admin/content`);
      return;
    }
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

  const ready = mission || planet !== null || isStory;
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
          {saved ? (
            <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
                <PencilIcon className="size-3.5" />
                {t.draft}
              </span>
              {(isStory ? t.story.autosaved : t.savedAt).replace(
                "{time}",
                formatDate(locale, new Date(saved), { hour: "2-digit", minute: "2-digit" }),
              )}
            </p>
          ) : (
            <p className="text-[13px] leading-5 font-medium text-ink-muted">{t.subtitle}</p>
          )}
        </header>
        {!isPlan && <div className="hidden gap-3 md:flex">{actions}</div>}
      </div>

      {banner && <FixBanner shown={shown} />}
      {(isStory ? story.failed : failed) && <AlertBanner tone="danger">{t.failed}</AlertBanner>}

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
          disabled={id !== null || story.ids.story !== null}
          hint={type ? t.typeHints[type] : undefined}
        />
      </section>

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
          <VideoCard
            state={media.video}
            error={media.videoError}
            onPick={(file) => void pickVideo(file)}
            onLength={media.onLength}
          />
          <Challenges planet={planet} form={lesson} set={setPlanet} shown={shown} />
        </>
      )}
      {isStory && <StorySteps builder={story} today={today} />}
      {type === "quran" && <QuranPlans />}
      {type === "arabic" && <ArabicPlans />}
      {/* On phones the design puts them under the form */}
      {!isPlan && <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>}
    </>
  );
}
