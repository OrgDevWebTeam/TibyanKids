import { AlertBanner, Button } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  COMPETENCIES,
  type Competency,
  type Missing,
  type MissionForm,
  missionProblems,
  onPlanet,
  planetOf,
  saveMission,
  sendToReview,
} from "@/features/content/utils/add-content";
import { dayMonth } from "@/features/content/utils/content-list";
import { type LoadedMission, loadMission } from "@/features/content/utils/edit-mission";
import { startVersion } from "@/features/content/utils/edit-planet";
import { zonedNow } from "@/shared/utils/weekly-time";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { FixBanner } from "@/features/content/components/fix-banner";
import { MISSION_WORDS, useOneLanguage } from "@/features/content/utils/one-language";
import { LanguageNote, OneLanguage } from "@/features/content/components/form-languages";
import { MissionCards } from "@/features/content/components/mission-form";

// Edit task (tibyan v2, "content admin", 438-179819, /admin/tasks/edit, with the task's id in the
// link's state): a published task of its own in Add content's Task form. Children keep the
// published one: "Send to review" makes a new draft version, saves the changes there and sends
// it. "Discard changes" goes back to its planet on Planets
// Content. A story's tasks are edited inside the story.

type Loaded =
  { stage: "loading" } | { stage: "failed" } | { stage: "ready"; mission: LoadedMission };

/** Edits a family task. */
export function Component() {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const state = useLocation().state as { id?: string; moveTo?: string } | null;
  const id = state?.id ?? "";
  // Dragged to another planet on Planets Content
  const moveTo = COMPETENCIES.find((planet) => planet === state?.moveTo);
  const [loaded, setLoaded] = useState<Loaded>({ stage: "loading" });

  const open = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setLoaded({ stage: "loading" });
    const result = await loadMission(session.token, id);
    setLoaded(result.ok ? { stage: "ready", mission: result.data } : { stage: "failed" });
  }, [id]);

  useEffect(() => {
    if (id) void open();
  }, [id, open]);

  // Opened with no task to edit, such as from a typed address: back to the list
  if (!id) return <Navigate to={`/${locale}/admin/planets-content`} replace />;

  if (loaded.stage !== "ready") {
    return (
      <>
        <PageTitle title={dict.contentAdmin.tasks.editTitle} />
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
  return <EditMission id={id} loaded={loaded.mission} moveTo={moveTo} />;
}

type EditProps = { id: string; loaded: LoadedMission; moveTo?: Competency };

/** The task's fields, saved or moved. */
function EditMission({ id, loaded, moveTo }: EditProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const p = dict.contentAdmin.planets;
  const m = dict.contentAdmin.tasks;
  const navigate = useNavigate();
  const { meta } = loaded;
  const [form, setForm] = useState<MissionForm>({
    ...loaded.form,
    ...(moveTo ? onPlanet(loaded.form, moveTo) : {}),
  });
  const [shown, setShown] = useState<Missing[]>([]);
  const [banner, setBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"failed" | "inUse" | null>(meta.inProgress ? "inUse" : null);
  const top = useRef<HTMLDivElement>(null);
  const language = useOneLanguage(locale, MISSION_WORDS, loaded.form, setForm);
  const family = planetOf(loaded.form) === "family";
  const title = family ? m.editFamilyTitle : m.editTitle;
  /** Its planet on Planets Content: as published, or the one it was just sent for. */
  const planetPage = (on: MissionForm) => {
    const planet = planetOf(on);
    const open = planet === "future_skills" ? "story" : planet;
    return `/${locale}/admin/planets-content${open ? `?open=${open}` : ""}`;
  };

  const set = (patch: Partial<MissionForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0)
      setShown(language.check(next, missionProblems).filter((key) => shown.includes(key)));
  };

  async function send() {
    const missing = language.check(form, missionProblems);
    setShown(missing);
    setBanner(missing.length > 0);
    setFailed(null);
    if (missing.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(true);
    // Before the new version, so a translation that fails leaves none behind
    const whole = await language.complete(session.token, form);
    const made = whole.ok ? await startVersion(session.token, id) : null;
    if (!whole.ok || !made) {
      setFailed(!whole.ok && whole.both ? null : "failed");
    } else if (!made.ok) {
      setFailed(made.error.status === 409 ? "inUse" : "failed");
    } else {
      const saved = await saveMission(session.token, whole.form, made.data);
      if (saved.ok && (await sendToReview(session.token, made.data)).ok) {
        void navigate(planetPage(form));
        return;
      }
      setFailed("failed");
    }
    setSaving(false);
    top.current?.scrollIntoView({ block: "start" });
  }

  const metaLine = m.editMeta
    .replace("{date}", dayMonth(locale, new Date(meta.publishedAt)))
    .replace(meta.code ? "{code}" : /( · )?\{code\}( · )?/, meta.code ?? "");
  const actions = (
    <>
      <Button
        variant="secondary"
        disabled={saving}
        onClick={() => void navigate(planetPage(loaded.form))}
      >
        {p.discard}
      </Button>
      <Button
        // Only one new version at a time: the one in Drafts or In review goes first
        disabled={saving || failed === "inUse"}
        aria-busy={saving}
        onClick={() => void send()}
      >
        {t.sendToReview}
      </Button>
    </>
  );
  const today = zonedNow(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone).today;

  return (
    <>
      <PageTitle title={title} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{title}</h1>
          <p className="text-[13px] leading-5 font-medium text-ink-muted">{metaLine}</p>
        </header>
        <div className="hidden gap-3 md:flex">{actions}</div>
      </div>

      {banner && <FixBanner shown={shown} one={language.one} family={family} />}
      {failed && (
        <AlertBanner tone={failed === "inUse" ? "warning" : "danger"}>
          {failed === "inUse" ? p.inUse : t.failed}
        </AlertBanner>
      )}

      <LanguageNote why={language.why} />
      <OneLanguage value={language.one}>
        <MissionCards form={form} set={set} shown={shown} today={today} />
      </OneLanguage>
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}
