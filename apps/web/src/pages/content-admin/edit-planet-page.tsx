import { AlertBanner, Button } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import { sendToReview } from "@/features/content-admin/add-content";
import { type PlanetForm, planetProblems, savePlanet } from "@/features/content-admin/add-planet";
import {
  type LoadedPlanet,
  discardVersion,
  loadPlanet,
  startVersion,
} from "@/features/content-admin/edit-planet";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { FixBanner, type Shown } from "./fix-banner";
import { Challenges, PlanetCard, PlanetDetails } from "./planet-form";
import { useVideo } from "./use-video";
import { VideoCard } from "./video-card";

// Edit planet content (tibyan v2, "content admin", 450-189859, /admin/planets-content/edit, with the
// lesson's id in the link's state): a published Faith or Manners lesson in the New planet content
// form. Children keep the published version: "Send to review" makes a new draft version, saves the
// changes there and sends it. "Discard changes" goes back to the list.

type Loaded = { stage: "loading" } | { stage: "failed" } | { stage: "ready"; lesson: LoadedPlanet };

/** "2 Dec" and "2 ديسمبر", as the design writes them. */
function dayMonth(locale: "en" | "ar", date: Date) {
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date)
    : formatDate(locale, date, { day: "numeric", month: "long" });
}

export function Component() {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const id = (useLocation().state as { id?: string } | null)?.id ?? "";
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
  return <EditPlanet id={id} loaded={loaded.lesson} />;
}

function EditPlanet({ id, loaded }: { id: string; loaded: LoadedPlanet }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const p = dict.contentAdmin.planets;
  const navigate = useNavigate();
  const { planet, meta } = loaded;
  const [lesson, setLesson] = useState<PlanetForm>(loaded.form);
  const [shown, setShown] = useState<Shown[]>([]);
  const [banner, setBanner] = useState(false);
  // The draft version the changes go to, made when they are first saved
  const [version, setVersion] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "review" | "discard">("idle");
  const [failed, setFailed] = useState<"failed" | "inUse" | null>(meta.inProgress ? "inUse" : null);
  const top = useRef<HTMLDivElement>(null);
  const list = `/${locale}/admin/planets-content`;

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
  );

  const change = (patch: Partial<PlanetForm>) => {
    const next = { ...lesson, ...patch };
    setLesson(next);
    if (shown.length > 0)
      setShown(planetProblems(next, planet, media.busy).filter((key) => shown.includes(key)));
  };

  async function send() {
    const missing = planetProblems(lesson, planet, media.busy);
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
    const made = await versionId(session.token);
    if (made) {
      const saved = await savePlanet(session.token, lesson, planet, made);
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
    .replace("{planet}", p.planetNames[planet])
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

      <AlertBanner tone="info" title={p.bannerTitle}>
        {p.bannerBody}
      </AlertBanner>
      {banner && <FixBanner shown={shown} />}
      {failed && (
        <AlertBanner tone={failed === "inUse" ? "warning" : "danger"}>
          {failed === "inUse" ? p.inUse : t.failed}
        </AlertBanner>
      )}

      <PlanetDetails
        form={lesson}
        set={change}
        shown={shown}
        category={{ value: planet, onChange: () => undefined, locked: true }}
      />
      <PlanetCard planet={planet} form={lesson} set={change} shown={shown} />
      <VideoCard
        state={media.video}
        error={media.videoError}
        onPick={(file) =>
          void media.pick(file).then((done) => {
            if (done) setShown((now) => now.filter((key) => key !== "video"));
          })
        }
        onLength={media.onLength}
      />
      <Challenges planet={planet} form={lesson} set={change} shown={shown} />
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}
