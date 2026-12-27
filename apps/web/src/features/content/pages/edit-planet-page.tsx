import { AlertBanner, Button } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { sendToReview } from "@/features/content/utils/add-content";
import { type PlanetForm, planetProblems, savePlanet } from "@/features/content/utils/add-planet";
import {
  type LoadedPlanet,
  discardVersion,
  loadPlanet,
  startVersion,
} from "@/features/content/utils/edit-planet";
import { dayMonth } from "@/features/content/utils/content-list";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { FixBanner, type Shown } from "@/features/content/components/fix-banner";
import { LessonParts } from "@/features/content/components/lesson-parts";
import { PlanetCard } from "@/features/content/components/planet-form";
import { PlanetDetails } from "@/features/content/components/planet-details";
import { PLANET_WORDS, useOneLanguage } from "@/features/content/utils/one-language";
import { LEVELS, type Level } from "@/features/content/utils/content-list";
import { LanguageNote, OneLanguage } from "@/features/content/components/form-languages";
import { useVideo } from "@/features/content/hooks/use-video";

// Edit planet content (tibyan v2, "content admin", 450-189859, /admin/planets-content/edit, with the
// lesson's id in the link's state): a published Faith or Manners lesson in the New planet content
// form. Children keep the published version: "Send to review" makes a new draft version, saves the
// changes there and sends it. "Discard changes" goes back to the list. A lesson
// dragged to the other planet opens here with that planet's card to fill in.

type Loaded = { stage: "loading" } | { stage: "failed" } | { stage: "ready"; lesson: LoadedPlanet };

/** Edits a planet's lesson. */
export function Component() {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const state = useLocation().state as {
    id?: string;
    moveTo?: string;
    level?: string;
  } | null;
  const id = state?.id ?? "";
  // Dragged to the other planet on Planets Content
  const moveTo = (["faith", "character"] as const).find((planet) => planet === state?.moveTo);
  // Moved to another level there
  const level = LEVELS.find((item) => item === state?.level);
  const [loaded, setLoaded] = useState<Loaded>({ stage: "loading" });

  const open = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setLoaded({ stage: "loading" });
    const result = await loadPlanet(session.token, id);
    setLoaded(result.ok ? { stage: "ready", lesson: result.data } : { stage: "failed" });
  }, [id]);

  useEffect(() => {
    if (id) void open();
  }, [id, open]);

  // Opened with no lesson to edit, such as from a typed address: back to the list
  if (!id) return <Navigate to={`/${locale}/admin/planets-content`} replace />;

  if (loaded.stage !== "ready") {
    return (
      <>
        <PageTitle title={dict.contentAdmin.planets.title} />
        {loaded.stage === "failed" ? (
          <AlertBanner tone="danger" title={e.loadFailed}>
            <Button variant="secondary" onClick={() => void open()} className="mt-2">
              {e.retry}
            </Button>
          </AlertBanner>
        ) : (
          <p role="status" className="text-ink-muted">
            {e.loading}
          </p>
        )}
      </>
    );
  }
  return <EditPlanet id={id} loaded={loaded.lesson} moveTo={moveTo} level={level} />;
}

type EditPlanetProps = {
  id: string;
  loaded: LoadedPlanet;
  moveTo?: LoadedPlanet["planet"];
  level?: Level;
};

/** The lesson's fields, saved or moved. */
function EditPlanet({ id, loaded, moveTo, level }: EditPlanetProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const p = dict.contentAdmin.planets;
  const navigate = useNavigate();
  const { meta } = loaded;
  const planet = moveTo ?? loaded.planet;
  const moved = planet !== loaded.planet;
  const [lesson, setLesson] = useState<PlanetForm>({
    ...loaded.form,
    level: level ?? loaded.form.level,
  });
  const [shown, setShown] = useState<Shown[]>([]);
  const [banner, setBanner] = useState(false);
  // The draft version the changes go to, made when they are first saved
  const [version, setVersion] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "review" | "discard">("idle");
  const [failed, setFailed] = useState<"failed" | "inUse" | null>(meta.inProgress ? "inUse" : null);
  const top = useRef<HTMLDivElement>(null);
  const language = useOneLanguage(locale, PLANET_WORDS, loaded.form, setLesson);
  const problems = (form: PlanetForm) =>
    language.check(form, (whole) => planetProblems(whole, planet, media.busy));
  const list = `/${locale}/admin/planets-content?open=${planet}`;

  /** The draft version, made the first time; null when it could not be made. */
  async function versionId(token: string) {
    if (version) return version;
    const made = await startVersion(token, id);
    if (!made.ok) {
      setFailed(made.error.status === 409 ? "inUse" : "failed");
      return null;
    }
    setVersion(made.data);
    return made.data;
  }

  // A new video goes to the draft version, never to the published lesson
  const media = useVideo(
    version,
    async () => {
      const session = getSession();
      if (session.status !== "signed-in") return { error: "uploadFailed" };
      const made = await versionId(session.token);
      return made ? { id: made } : { error: "uploadFailed" };
    },
    meta.video,
    version ?? id,
  );

  const change = (patch: Partial<PlanetForm>) => {
    const next = { ...lesson, ...patch };
    setLesson(next);
    if (shown.length > 0) setShown(problems(next).filter((key) => shown.includes(key)));
  };

  async function send() {
    const missing = problems(lesson);
    setShown(missing);
    setBanner(missing.length > 0);
    setFailed(null);
    if (missing.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving("review");
    const whole = await language.complete(session.token, lesson);
    if (!whole.ok) {
      setSaving("idle");
      setFailed(whole.both ? null : "failed");
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const made = await versionId(session.token);
    if (made) {
      const saved = await savePlanet(session.token, whole.form, planet, made, moved);
      if (saved.ok && (await sendToReview(session.token, made)).ok) {
        void navigate(list);
        return;
      }
      setFailed("failed");
    }
    setSaving("idle");
    top.current?.scrollIntoView({ block: "start" });
  }

  async function discard() {
    const session = getSession();
    // Only a new video has saved anything: its draft version is let go
    if (version && session.status === "signed-in") {
      setSaving("discard");
      await discardVersion(session.token, version);
    }
    void navigate(list);
  }

  const metaLine = p.editMeta
    .replace("{date}", dayMonth(locale, new Date(meta.publishedAt)))
    .replace("{planet}", p.names[loaded.planet])
    .replace(meta.code ? "{code}" : /( · )?\{code\}( · )?/, meta.code ?? "");
  const actions = (
    <>
      <Button
        variant="secondary"
        disabled={saving !== "idle"}
        aria-busy={saving === "discard"}
        onClick={() => void discard()}
      >
        {p.discard}
      </Button>
      <Button
        // Only one new version at a time: the one in Drafts or In review goes first
        disabled={saving !== "idle" || failed === "inUse"}
        aria-busy={saving === "review"}
        onClick={() => void send()}
      >
        {t.sendToReview}
      </Button>
    </>
  );

  return (
    <>
      <PageTitle title={loaded.form.title} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">
            {locale === "ar" && loaded.form.arabicTitle
              ? loaded.form.arabicTitle
              : loaded.form.title}
          </h1>
          <p className="text-[13px] leading-5 font-medium text-ink-muted">{metaLine}</p>
        </header>
        <div className="hidden gap-3 md:flex">{actions}</div>
      </div>

      <AlertBanner
        tone="info"
        title={moved ? p.movingTitle.replace("{planet}", p.names[planet]) : p.bannerTitle}
      >
        {moved ? p.movingBody.replace("{planet}", p.names[loaded.planet]) : p.bannerBody}
      </AlertBanner>
      {banner && <FixBanner shown={shown} one={language.one} />}
      {failed && (
        <AlertBanner tone={failed === "inUse" ? "warning" : "danger"}>
          {failed === "inUse" ? p.inUse : t.failed}
        </AlertBanner>
      )}

      <LanguageNote why={language.why} />
      <OneLanguage value={language.one}>
        <PlanetDetails
          form={lesson}
          set={change}
          shown={shown}
          category={{ value: planet, onChange: () => undefined, locked: true }}
        />
        <PlanetCard planet={planet} form={lesson} set={change} shown={shown} />
        <LessonParts
          form={lesson}
          set={change}
          shown={shown}
          media={media}
          onVideo={() => setShown((now) => now.filter((key) => key !== "video"))}
        />
      </OneLanguage>
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}
