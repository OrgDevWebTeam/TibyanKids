import { AlertBanner, Button } from "@tibyan/ui";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import { sendToReview } from "@/features/content-admin/add-content";
import {
  EMPTY_PLANET,
  type Planet,
  type PlanetForm,
  type PlanetMissing,
  planetDraftProblems,
  planetProblems,
  savePlanet,
} from "@/features/content-admin/add-planet";
import { PencilIcon } from "@/features/dashboard/dashboard-icons";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { FixBanner, type Shown } from "./fix-banner";
import { Challenges, PlanetCard, PlanetDetails } from "./planet-form";
import { useVideo } from "./use-video";
import { VideoCard } from "./video-card";

// New planet content (tibyan v2, "content admin", 450-189168 and 450-189518, /admin/planets-content/new):
// the Faith and Manners form of Add content, with Ola's Category (Faith or Manners) in its details
// card. "Save draft" keeps it; "Send to review" checks everything first and lists what is missing.

type Saving = "idle" | "draft" | "review";

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const p = dict.contentAdmin.planets;
  const navigate = useNavigate();
  const [planet, setPlanet] = useState<Planet | null>(null);
  const [lesson, setLesson] = useState<PlanetForm>(EMPTY_PLANET);
  const [shown, setShown] = useState<Shown[]>([]);
  const [banner, setBanner] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState<Saving>("idle");
  const [failed, setFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  /** What is missing; the category first, as the form shows it. */
  function problems(form: PlanetForm, chosen: Planet | null, review: boolean): Shown[] {
    const rest: PlanetMissing[] =
      review && chosen ? planetProblems(form, chosen, media.busy) : planetDraftProblems(form);
    return chosen ? rest : [...rest.filter((key) => key === "title"), "category"];
  }

  // The video belongs to a saved lesson: save the draft first
  const media = useVideo(id, async () => {
    if (id) return { id };
    const session = getSession();
    if (session.status !== "signed-in") return { error: "uploadFailed" };
    if (!planet || planetDraftProblems(lesson).length > 0) {
      setShown(problems(lesson, planet, false));
      return { error: "needsTitle" };
    }
    const saved = await savePlanet(session.token, lesson, planet, null);
    if (!saved.ok) return { error: "uploadFailed" };
    setId(saved.data.id);
    setSavedAt(saved.data.savedAt);
    return { id: saved.data.id };
  });

  const change = (patch: Partial<PlanetForm>) => {
    const next = { ...lesson, ...patch };
    setLesson(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0)
      setShown(problems(next, planet, banner).filter((key) => shown.includes(key)));
  };

  async function save(next: "draft" | "review") {
    const missing = problems(lesson, planet, next === "review");
    setShown(missing);
    setBanner(next === "review" && missing.length > 0);
    setFailed(false);
    if (missing.length > 0 || !planet) {
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(next);
    const saved = await savePlanet(session.token, lesson, planet, id);
    if (saved.ok) {
      setId(saved.data.id);
      setSavedAt(saved.data.savedAt);
      if (next === "review" && (await sendToReview(session.token, saved.data.id)).ok) {
        void navigate(`/${locale}/admin/planets-content`);
        return;
      }
    }
    setSaving("idle");
    if (!saved.ok || next === "review") setFailed(true);
  }

  const actions = (
    <>
      <Button
        variant="secondary"
        disabled={saving !== "idle"}
        aria-busy={saving === "draft"}
        onClick={() => void save("draft")}
      >
        {t.saveDraft}
      </Button>
      <Button
        disabled={!planet || saving !== "idle"}
        aria-busy={saving === "review"}
        onClick={() => void save("review")}
      >
        {t.sendToReview}
      </Button>
    </>
  );

  return (
    <>
      <PageTitle title={p.newTitle} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{p.newTitle}</h1>
          {savedAt ? (
            <p className="flex items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
                <PencilIcon className="size-3.5" />
                {t.draft}
              </span>
              {t.savedAt.replace(
                "{time}",
                formatDate(locale, new Date(savedAt), { hour: "2-digit", minute: "2-digit" }),
              )}
            </p>
          ) : (
            <p className="text-[13px] leading-5 font-medium text-ink-muted">{p.newSubtitle}</p>
          )}
        </header>
        <div className="hidden gap-3 md:flex">{actions}</div>
      </div>

      {banner && <FixBanner shown={shown} />}
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}

      <PlanetDetails
        form={lesson}
        set={change}
        shown={shown}
        category={{
          value: planet,
          onChange: (next) => {
            setPlanet(next);
            if (shown.length > 0)
              setShown(problems(lesson, next, banner).filter((key) => shown.includes(key)));
          },
          // Once saved, the planet cannot change
          locked: id !== null,
        }}
      />
      {planet && <PlanetCard planet={planet} form={lesson} set={change} shown={shown} />}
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
      <Challenges planet={planet ?? "faith"} form={lesson} set={change} shown={shown} />
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}
