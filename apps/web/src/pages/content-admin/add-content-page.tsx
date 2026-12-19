import { AlertBanner, Button } from "@tibyan/ui";
import { useRef, useState } from "react";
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
import { FormSelect } from "./form-parts";
import { MissionCards } from "./mission-form";
import { StorySteps, useStoryBuilder } from "./story-builder";
import { Challenges, PlanetCard, PlanetDetails } from "./planet-form";
import { VideoCard } from "./video-card";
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
// builder of Building a Story (story-builder.tsx); Quran and Arabic wait for Ola's forms.

/** Card: radius/2xl on the page's lavender, 24px inside. */
const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";

type Saving = "idle" | "draft" | "review";

/** The planet of a Faith or Manners lesson, as the API's domain. */
const planetOf = (type: ContentType | null): Planet | null =>
  type === "faith" ? "faith" : type === "manners" ? "character" : null;

/** The breadcrumb sign: it turns round by itself in Arabic. */
const CRUMB_SIGN = "›";

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const navigate = useNavigate();
  // Missions' "Add mission" opens it with Task picked
  const asked = (useLocation().state as { type?: unknown } | null)?.type;
  const [type, setType] = useState<ContentType | null>(asked === "task" ? "task" : null);
  const [form, setForm] = useState<MissionForm>(EMPTY_MISSION);
  const [lesson, setLesson] = useState<PlanetForm>(EMPTY_PLANET);
  const [shown, setShown] = useState<(Missing | PlanetMissing)[]>([]);
  const [banner, setBanner] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState<Saving>("idle");
  const [failed, setFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const story = useStoryBuilder(top);

  const mission = type === "task";
  const planet = planetOf(type);
  const isStory = type === "story";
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
  const media = useVideo(id, async () => {
    if (id) return { id };
    const session = getSession();
    if (session.status !== "signed-in" || !planet) return { error: "uploadFailed" };
    if (planetDraftProblems(lesson).length > 0) return { error: "needsTitle" };
    const saved = await savePlanet(session.token, lesson, planet, null);
    if (!saved.ok) return { error: "uploadFailed" };
    setId(saved.data.id);
    setSavedAt(saved.data.savedAt);
    return { id: saved.data.id };
  });
  const videoNotReady = media.busy;

  async function pickVideo(file: File) {
    if (!planet) return;
    if (await media.pick(file)) setShown((now) => now.filter((key) => key !== "video"));
  }

  async function save(next: "draft" | "review") {
    if (isStory) return void story.save();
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
        // A story goes to review once Ola's Challenge, Outcomes and Preview steps are built
        disabled={!ready || isStory || busy}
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
        <div className="hidden gap-3 md:flex">{actions}</div>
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
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}
