import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { COMPETENCIES } from "@/features/content/utils/add-content";
import { uploadVideo, videoOf, videoProblem } from "@/features/content/utils/add-planet";
import { type StoryIds } from "@/features/content/utils/story-body";
import {
  CHANGEABLE,
  type EditorForm,
  type EditorMeta,
  type EditorMissing,
  type LoadedStory,
  editorProblems,
  loadStory,
  removeVideo,
  saveEditor,
} from "@/features/content/utils/story-editor";
import { PencilIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { zonedNow } from "@/shared/utils/weekly-time";
import { formatAgo, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { EDITOR_WORDS, mirrored, useOneLanguage } from "@/features/content/utils/one-language";
import {
  EditorVideo,
  OutcomeList,
  Required,
  TagsCard,
} from "@/features/content/components/editor-parts";
import { FormSelect } from "@/features/content/components/form-parts";
import { DateField } from "@/features/content/components/form-dates";
import { LanguageNote, OneLanguage, Sides } from "@/features/content/components/form-languages";
import { CARD } from "@/features/content/components/planet-form-look";
import { Competencies, MissionFields } from "@/features/content/components/story-form";
import {
  VIDEO_POLL_MS,
  type VideoError,
  uploadError,
} from "@/features/content/components/video-card";

// The Content editor (tibyan v2, "content admin", 119-4329, /admin/content/edit, with the content's
// id in the link's state, so no data is in the address). Ola has drawn it for
// a story: the title, the video, the challenge question, the story mission, an optional second
// mission and the outcomes, with the age band and level as Tags. Only draft and rejected content can
// be changed; anything else opens read-only. A story goes to review once Ola's other Story steps are
// drawn, as on Add content (docs/contracts/content-add.md, "Stories").

const CRUMB_SIGN = "›";
const SECTION = "flex flex-col gap-3";
const SECTION_TITLE = "leading-6 font-bold text-ink";
const PANEL = "flex flex-col gap-4 rounded-card bg-secondary/40 p-3.5";

type Loaded = { stage: "loading" } | { stage: "failed" } | { stage: "ready"; story: LoadedStory };

export function Component() {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const id = (useLocation().state as { id?: string } | null)?.id ?? "";
  const [loaded, setLoaded] = useState<Loaded>({ stage: "loading" });

  const open = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setLoaded({ stage: "loading" });
    const result = await loadStory(session.token, id);
    setLoaded(result.ok ? { stage: "ready", story: result.data } : { stage: "failed" });
  }, [id]);

  useEffect(() => {
    if (id) void open();
  }, [id, open]);

  // Opened with no content to edit, such as from a typed address: back to the list
  if (!id) return <Navigate to={`/${locale}/admin/content`} replace />;

  if (loaded.stage !== "ready") {
    return (
      <>
        <PageTitle title={e.title} />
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
  return <Editor id={id} story={loaded.story} />;
}

function Editor({ id, story }: { id: string; story: LoadedStory }) {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const add = dict.contentAdmin.add;
  const [meta, setAllMeta] = useState<EditorMeta>(story.meta);
  const [savedTitle, setSavedTitle] = useState(story.form.title);
  const [form, setForm] = useState<EditorForm>(story.form);
  const language = useOneLanguage(locale, EDITOR_WORDS, story.form, setForm);
  const problemsOf = (now: EditorForm) =>
    editorProblems(language.one ? mirrored(now, EDITOR_WORDS, locale) : now);
  const [ids, setIds] = useState<StoryIds>(story.ids);
  const [shown, setShown] = useState<EditorMissing[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<VideoError | "removeFailed" | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const setMeta = (patch: Partial<EditorMeta>) => setAllMeta((now) => ({ ...now, ...patch }));

  // An AVI or MKV is made ready on the server: ask how it is going until it is done
  const processing = meta.video?.status === "processing";
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      void videoOf(session.token, id).then((result) => {
        if (result.ok && result.data?.status !== "processing") setMeta({ video: result.data });
      });
    }, VIDEO_POLL_MS);
    return () => window.clearInterval(timer);
  }, [processing, id]);

  const readOnly = !(CHANGEABLE as readonly string[]).includes(meta.status);
  const change = (patch: Partial<EditorForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0) setShown(problemsOf(next).filter((key) => shown.includes(key)));
  };

  async function save() {
    const problems = problemsOf(form);
    setShown(problems);
    setFailed(false);
    if (problems.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(true);
    const whole = await language.complete(session.token, form);
    if (!whole.ok) {
      setSaving(false);
      setFailed(!whole.both);
      top.current?.scrollIntoView({ block: "start" });
      return;
    }
    const saved = await saveEditor(session.token, whole.form, ids, meta.rest);
    if (saved.ok) {
      setIds(saved.data.ids);
      // The version, who saved it and when come back from the server
      const fresh = await loadStory(session.token, id);
      if (fresh.ok) {
        setAllMeta(fresh.data.meta);
        setSavedTitle(whole.form.title.trim());
      }
    }
    setSaving(false);
    if (!saved.ok) setFailed(true);
  }

  async function pickVideo(file: File) {
    setVideoError(null);
    const problem = videoProblem(file);
    if (problem) return setVideoError(problem);
    const session = getSession();
    if (session.status !== "signed-in") return;
    setUploading(file.name);
    // Ola's file row shows no length, and the editor has no preview to read it from
    const sent = await uploadVideo(session.token, id, file, null);
    setUploading(null);
    if (sent.ok) return setMeta({ video: sent.data });
    setVideoError(uploadError(sent.error.status, file.name));
  }

  async function dropVideo() {
    setVideoError(null);
    const session = getSession();
    if (session.status !== "signed-in") return;
    const removed = await removeVideo(session.token, id);
    if (removed.ok) setMeta({ video: null });
    else setVideoError("removeFailed");
  }

  const today = zonedNow(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone).today;
  // The name keeps its own direction inside the sentence ("بواسطة Huda K.")
  const [beforeName = "", afterName = ""] = (meta.updatedBy ? e.meta : e.metaNoName)
    .replace("{version}", formatNumber(locale, meta.version))
    .replace("{ago}", formatAgo(locale, new Date(meta.updatedAt), new Date()))
    .split("{name}");
  const chosen = form.mission.competencies;
  const status = e.statuses[meta.status as keyof typeof e.statuses] ?? meta.status;

  const actions = !readOnly && (
    <>
      <Button variant="secondary" disabled={saving} aria-busy={saving} onClick={() => void save()}>
        {add.saveDraft}
      </Button>
      {/* A story goes to review once Ola's other Story steps are drawn, as on Add content */}
      <Button disabled>{add.sendToReview}</Button>
    </>
  );

  return (
    <>
      <PageTitle title={savedTitle || e.title} />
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
              <li aria-current="page">{dict.contentAdmin.content.kinds.story}</li>
            </ol>
          </nav>
          <h1 className="text-[2rem] leading-10 font-bold break-words text-ink">{savedTitle}</h1>
          <p className="flex flex-wrap items-center gap-2 text-[13px] leading-5 font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5">
              <PencilIcon className="size-3.5" />
              {status}
            </span>
            <span>
              {beforeName}
              {meta.updatedBy && <bdi>{meta.updatedBy}</bdi>}
              {afterName}
            </span>
          </p>
        </header>
        {actions && <div className="hidden gap-3 md:flex">{actions}</div>}
      </div>

      {readOnly && (
        <AlertBanner tone="info" title={e.readOnlyTitle}>
          {e.readOnly}
        </AlertBanner>
      )}
      {failed && <AlertBanner tone="danger">{add.failed}</AlertBanner>}

      {!readOnly && <LanguageNote why={language.why} />}
      {/* Read-only content shows both languages and turns every field off at once */}
      <OneLanguage value={language.one && !readOnly}>
        <fieldset disabled={readOnly} className="contents">
          <legend className="sr-only">{savedTitle}</legend>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.72fr)_minmax(0,1fr)]">
            <div className="xl:order-last">
              <TagsCard
                ages={form.ages}
                levels={form.levels}
                disabled={readOnly}
                onAges={(ages) => change({ ages })}
                onLevels={(levels) => change({ levels })}
              />
            </div>

            <section className={`${CARD} gap-6!`} aria-labelledby="editor-details">
              <h2 id="editor-details" className="text-xl leading-7 font-bold text-ink">
                {e.details}
              </h2>

              <fieldset className={SECTION}>
                <legend className={`mb-3 ${SECTION_TITLE}`}>
                  <Required text={e.titleLabel} />
                </legend>
                <Sides>
                  {(lang, side) => (
                    <TextField
                      id={`editor-title-${lang}`}
                      label={add.panels[lang].title}
                      value={lang === "en" ? form.title : form.arabicTitle}
                      dir={lang === "ar" ? "rtl" : "ltr"}
                      maxLength={200}
                      onChange={(event) =>
                        change(
                          lang === "en"
                            ? { title: event.target.value }
                            : { arabicTitle: event.target.value },
                        )
                      }
                      error={
                        side.error && shown.includes("title") ? add.story.titleError : undefined
                      }
                      className="min-h-16!"
                    />
                  )}
                </Sides>
              </fieldset>

              <EditorVideo
                video={meta.video}
                uploading={uploading}
                error={videoError}
                onPick={(file) => void pickVideo(file)}
                onRemove={() => void dropVideo()}
              />

              <fieldset className={SECTION}>
                <legend className={`mb-3 ${SECTION_TITLE}`}>{e.challenge}</legend>
                <Sides>
                  {(lang) => (
                    <TextField
                      id={`editor-question-${lang}`}
                      label={add.panels[lang].question}
                      value={lang === "en" ? form.question : form.arabicQuestion}
                      dir={lang === "ar" ? "rtl" : "ltr"}
                      maxLength={300}
                      onChange={(event) =>
                        change(
                          lang === "en"
                            ? { question: event.target.value }
                            : { arabicQuestion: event.target.value },
                        )
                      }
                      className="min-h-16!"
                    />
                  )}
                </Sides>
              </fieldset>

              <section className={SECTION} aria-labelledby="editor-mission">
                <h3 id="editor-mission" className={SECTION_TITLE}>
                  {e.storyMission}
                </h3>
                <MissionFields
                  id="story-mission"
                  hints={false}
                  mission={form.mission}
                  onChange={(patch) => change({ mission: { ...form.mission, ...patch } })}
                  titleError={
                    shown.includes("missionTitle") ? add.story.missionTitleError : undefined
                  }
                />
                <Competencies
                  chosen={chosen}
                  onChange={(competencies) =>
                    change({ mission: { ...form.mission, competencies } })
                  }
                />
                <p className="-mt-1 text-[13px] leading-5 font-medium text-ink-muted">
                  {plural(locale, chosen.length, e.selected).replace(
                    "{names}",
                    COMPETENCIES.filter((item) => chosen.includes(item))
                      .map((item) => dict.contentAdmin.content.pillars[item])
                      .join(locale === "ar" ? "، " : ", "),
                  )}
                </p>
              </section>

              <section className={PANEL} aria-labelledby="editor-second">
                <div className="flex flex-col gap-1">
                  <h3 id="editor-second" className={SECTION_TITLE}>
                    {e.second}
                  </h3>
                  <p className="text-[13px] leading-5 font-medium text-ink-muted">{e.secondSub}</p>
                </div>
                <MissionFields
                  id="story-second"
                  hints={false}
                  mission={form.second}
                  onChange={(patch) => change({ second: { ...form.second, ...patch } })}
                />
                <div className="grid gap-4 md:grid-cols-2">
                  <FormSelect
                    label={add.planet}
                    placeholder={add.planetPlaceholder}
                    value={form.second.planet}
                    options={COMPETENCIES.map((value) => ({
                      value,
                      label: dict.contentAdmin.content.pillars[value],
                    }))}
                    onChange={(planet) => change({ second: { ...form.second, planet } })}
                    error={shown.includes("secondPlanet") ? add.story.secondPlanetError : undefined}
                  />
                  <DateField
                    locale={locale}
                    label={add.dayDate}
                    value={form.second.date}
                    today={today}
                    onChange={(date) => change({ second: { ...form.second, date } })}
                    labels={add}
                  />
                </div>
              </section>

              <OutcomeList outcomes={form.outcomes} onChange={(outcomes) => change({ outcomes })} />
            </section>
          </div>
        </fieldset>
      </OneLanguage>

      {/* On phones the design puts them under the form */}
      {actions && <div className="flex flex-col-reverse gap-3 md:hidden">{actions}</div>}
    </>
  );
}
