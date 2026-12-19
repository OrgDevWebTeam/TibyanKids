import { AlertBanner, Button } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  type Missing,
  type MissionForm,
  missionProblems,
  saveMission,
  sendToReview,
} from "@/features/content-admin/add-content";
import { dayMonth } from "@/features/content-admin/content-list";
import { type LoadedMission, loadMission } from "@/features/content-admin/edit-mission";
import { startVersion } from "@/features/content-admin/edit-planet";
import { zonedNow } from "@/features/sessions/weekly-time";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { FixBanner } from "./fix-banner";
import { MissionCards } from "./mission-form";

// Edit mission (tibyan v2, "content admin", 438-179819, /admin/missions/edit, with the mission's id in
// the link's state): a published mission of its own in Add content's Task form. Children keep the
// published mission: "Send to review" makes a new draft version, saves the changes there and sends
// it. "Discard changes" goes back to Missions. A story's missions are edited inside the story.

type Loaded =
  { stage: "loading" } | { stage: "failed" } | { stage: "ready"; mission: LoadedMission };

export function Component() {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const id = (useLocation().state as { id?: string } | null)?.id ?? "";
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

  // Opened with no mission to edit, such as from a typed address: back to the list
  if (!id) return <Navigate to={`/${locale}/admin/missions`} replace />;

  if (loaded.stage !== "ready") {
    return (
      <>
        <PageTitle title={dict.contentAdmin.missions.editTitle} />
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
  return <EditMission id={id} loaded={loaded.mission} />;
}

function EditMission({ id, loaded }: { id: string; loaded: LoadedMission }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const p = dict.contentAdmin.planets;
  const m = dict.contentAdmin.missions;
  const navigate = useNavigate();
  const { meta } = loaded;
  const [form, setForm] = useState<MissionForm>(loaded.form);
  const [shown, setShown] = useState<Missing[]>([]);
  const [banner, setBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"failed" | "inUse" | null>(meta.inProgress ? "inUse" : null);
  const top = useRef<HTMLDivElement>(null);
  const list = `/${locale}/admin/missions`;

  const set = (patch: Partial<MissionForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0) setShown(missionProblems(next).filter((key) => shown.includes(key)));
  };

  async function send() {
    const missing = missionProblems(form);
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
    const made = await startVersion(session.token, id);
    if (!made.ok) {
      setFailed(made.error.status === 409 ? "inUse" : "failed");
    } else {
      const saved = await saveMission(session.token, form, made.data);
      if (saved.ok && (await sendToReview(session.token, made.data)).ok) {
        void navigate(list);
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
      <Button variant="secondary" disabled={saving} onClick={() => void navigate(list)}>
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
      <PageTitle title={m.editTitle} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-4 md:flex-row md:items-center">
        <header className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{m.editTitle}</h1>
          <p className="text-[13px] leading-5 font-medium text-ink-muted">{metaLine}</p>
        </header>
        <div className="hidden gap-3 md:flex">{actions}</div>
      </div>

      {banner && <FixBanner shown={shown} />}
      {failed && (
        <AlertBanner tone={failed === "inUse" ? "warning" : "danger"}>
          {failed === "inUse" ? p.inUse : t.failed}
        </AlertBanner>
      )}

      <MissionCards form={form} set={set} shown={shown} today={today} />
      {/* On phones the design puts them under the form */}
      <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>
    </>
  );
}
