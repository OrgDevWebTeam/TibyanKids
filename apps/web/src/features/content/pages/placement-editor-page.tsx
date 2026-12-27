import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  EDITOR_KINDS,
  bodyOf,
  emptyForm,
  formErrors,
  formOf,
  missingFields,
  typeOf,
  type EditorKind,
  type PlacementForm,
} from "@/features/content/utils/placement-form";
import {
  archivePlacementItem,
  createPlacementItem,
  fieldErrors,
  loadPlacementItem,
  movePlacementItem,
  newPlacementVersion,
  placementLetters,
  placementProblems,
  problemsIn,
  referenceAyat,
  savePlacementItem,
  type BankProblem,
  type LetterOption,
  type PlacementMove,
  type PlacementVersion,
  type ReferenceAyah,
} from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { PlacementFields } from "@/features/content/components/placement-fields";
import { shownField } from "@/features/content/components/placement-field-props";
import { ItemTabs, ProblemList } from "@/features/content/components/placement-parts";
import { ApprovalLine, StatusTag, fill } from "@/features/content/components/placement-look";

// A placement item's editor (docs/contracts/placement-items.md). A new item is written here and
// saved as a draft; a draft or a rejected version is changed, sent to review or taken back; an
// approved one is published; a published one is never changed: a new version is made from it.
// The item's id, or a new item's kind, travels in the link's state, as on the Content editor.

type Opened = { id?: string; kind?: EditorKind } | null;

export function Component() {
  const { locale } = useI18n();
  const state = useLocation().state as Opened;
  const id = state?.id && /^[a-f0-9]{24}$/i.test(state.id) ? state.id : undefined;
  const kind = state?.kind && EDITOR_KINDS.includes(state.kind) ? state.kind : undefined;
  // Opened with nothing to edit, such as from a typed address: back to the list
  if (!id && !kind) return <Navigate to={`/${locale}/admin/placement`} replace />;
  return id ? <Saved key={id} id={id} /> : <Editor key={kind} version={null} kind={kind!} />;
}

const tokenOf = () => {
  const session = getSession();
  return session.status === "signed-in" ? session.token : "";
};

/** A saved version, read first. */
function Saved({ id }: { id: string }) {
  const t = useI18n().dict.placementAdmin;
  const [loaded, setLoaded] = useState<ApiResult<{ item: PlacementVersion }>>();
  const read = useCallback(() => {
    setLoaded(undefined);
    void loadPlacementItem(tokenOf(), id).then(setLoaded);
  }, [id]);
  useEffect(read, [read]);
  if (!loaded) return <Skeleton className="h-96 w-full rounded-card" />;
  if (!loaded.ok) {
    return (
      <>
        <PageTitle title={t.title} />
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={read}>
              {t.retry}
            </Button>
          }
        >
          {t.editor.loadFailed}
        </AlertBanner>
      </>
    );
  }
  const { item } = loaded.data;
  return <Editor version={item} kind={formOf(item).kind} />;
}

/** The letters and the ayat the fields choose from, read when the kind needs them. */
export function useChoices(kind: EditorKind) {
  const [letters, setLetters] = useState<{ recordings: boolean; letters: LetterOption[] } | null>(
    null,
  );
  const [ayat, setAyat] = useState<ReferenceAyah[] | null>(null);
  useEffect(() => {
    let live = true;
    if (kind === "arabic_listen") {
      void placementLetters(tokenOf()).then(
        (result) => live && result.ok && setLetters(result.data),
      );
    }
    if (kind === "quran_circle" || kind === "passage") {
      void referenceAyat(tokenOf()).then(
        (result) => live && result.ok && setAyat(result.data.ayat),
      );
    }
    return () => {
      live = false;
    };
  }, [kind]);
  return { letters, ayat };
}

type Notice =
  | "saved"
  | "submitted"
  | "withdrawn"
  | "published"
  | "archived"
  | "failed"
  | "codeTaken"
  | "conflict"
  | "missing";

const CHANGEABLE = ["draft", "rejected"];

function Editor({ version: first, kind }: { version: PlacementVersion | null; kind: EditorKind }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const e = t.editor;
  const navigate = useNavigate();
  const [version, setVersion] = useState(first);
  const [form, setForm] = useState<PlacementForm>(() => (first ? formOf(first) : emptyForm(kind)));
  const [saved, setSaved] = useState(form);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [problems, setProblems] = useState<BankProblem[]>([]);
  const [working, setWorking] = useState<{ id: string; version: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"publish" | "archive" | null>(null);
  const [tabs, setTabs] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const { letters, ayat } = useChoices(kind);

  const isNew = !version;
  const status = version?.status ?? "draft";
  const readOnly = !isNew && !CHANGEABLE.includes(status);
  const dirty =
    JSON.stringify(bodyOf(form)) !== JSON.stringify(bodyOf(saved)) || form.code !== saved.code;
  const base = `/${locale}/admin/placement`;

  const change = (patch: Partial<PlacementForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the API's errors go with the next change
    if (Object.keys(errors).length) {
      const still = new Set(missingFields(next, { isNew }));
      const kept = Object.entries(errors).filter(([key]) => still.has(key));
      setErrors(Object.fromEntries(kept));
      if (!kept.length && notice === "missing") show(null);
    }
  };

  function show(next: Notice | null, found: BankProblem[] = []) {
    setNotice(next);
    setProblems(found);
    top.current?.scrollIntoView({ block: "start" });
  }

  /** The version the API answered with: the form follows it. */
  function took(item: PlacementVersion) {
    setVersion(item);
    const now = formOf(item);
    setForm(now);
    setSaved(now);
    setErrors({});
    setTabs((n) => n + 1);
  }

  /** What the form lacks: marked, and nothing is sent. */
  function lacking(): boolean {
    const missing = missingFields(form, { isNew });
    if (!missing.length) return false;
    setErrors(Object.fromEntries(missing.map((key) => [key, e.required])));
    show("missing");
    return true;
  }

  /** A refused request: its errors on the fields, its problems in the list, or what happened. */
  function refused(result: Extract<ApiResult<unknown>, { ok: false }>) {
    const { error } = result;
    if (error.status === 400) {
      const found = formErrors(fieldErrors(error.body));
      setErrors(found);
      const elsewhere = Object.entries(found)
        .filter(([key]) => !shownField(key))
        .map(([field, message]) => ({ code: "item_invalid", field, message }));
      show("missing", elsewhere);
      return;
    }
    const found = problemsIn(error.body);
    if (error.status === 409 && found.length) return show("failed", found);
    if (error.status === 409 && isNew) return show("codeTaken");
    show(error.status === 409 ? "conflict" : "failed");
  }

  /** Saves the form; true when it is saved. A new item is created, then opened as saved. */
  async function save(): Promise<boolean> {
    if (lacking()) return false;
    setBusy(true);
    const token = tokenOf();
    const result = version
      ? await savePlacementItem(token, version.id, bodyOf(form))
      : await createPlacementItem(token, {
          type: typeOf(form.kind),
          code: form.code.trim(),
          body: bodyOf(form),
        });
    setBusy(false);
    if (!result.ok) {
      refused(result);
      return false;
    }
    if (!version) {
      void navigate(`${base}/edit`, { replace: true, state: { id: result.data.item.id } });
      return true;
    }
    took(result.data.item);
    return true;
  }

  async function move(step: PlacementMove, done: Notice) {
    if (!version) return;
    // Sending to review sends what is on the screen
    if (step === "submit-review" && dirty && !(await save())) return;
    setBusy(true);
    const result = await movePlacementItem(tokenOf(), version.id, step);
    setBusy(false);
    setConfirming(null);
    if (!result.ok) return refused(result);
    took(result.data.item);
    show(done);
  }

  async function archive() {
    if (!version) return;
    setBusy(true);
    const result = await archivePlacementItem(tokenOf(), version.id);
    setBusy(false);
    setConfirming(null);
    if (!result.ok) return refused(result);
    took(result.data.item);
    show("archived");
  }

  async function newVersion() {
    if (!version) return;
    setBusy(true);
    const result = await newPlacementVersion(tokenOf(), version.id);
    setBusy(false);
    if (!result.ok) {
      const open = result.error.body?.working as { id: string; version: number } | undefined;
      if (open) {
        setWorking(open);
        return show(null);
      }
      return refused(result);
    }
    void navigate(`${base}/edit`, { state: { id: result.data.item.id } });
  }

  const title = version ? version.code : e.newTitle;
  const notices: Partial<Record<Notice, string>> = {
    saved: e.saved,
    submitted: e.submitted,
    withdrawn: e.withdrawn,
    published: e.published,
    archived: e.archived,
  };
  const failures: Partial<Record<Notice, string>> = {
    failed: problems.length ? e.blocked : e.failed,
    codeTaken: e.codeTaken,
    conflict: e.conflict,
    missing: e.missing,
  };
  const lockedWhy =
    status === "published"
      ? e.readOnlyPublished
      : status === "archived"
        ? e.readOnlyArchived
        : e.readOnlyReview;

  return (
    <>
      <PageTitle title={title} />
      <div ref={top} className="flex scroll-mt-24 flex-col gap-3">
        <Link to={base} className={`self-start font-bold text-primary underline ${FOCUS_RING}`}>
          {e.back}
        </Link>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">
            <bdi>{title}</bdi>
          </h1>
          {version && (
            <>
              <span className="text-ink-muted">
                {fill(locale, e.version, { version: version.version })}
              </span>
              <StatusTag status={version.status} />
            </>
          )}
        </header>
        <p className="text-ink-muted">{t.kinds[form.kind]}</p>
        {version && <ApprovalLine version={version} details />}
      </div>

      {notice && notices[notice] && (
        <AlertBanner tone="success">
          <span role="status">{notices[notice]}</span>
        </AlertBanner>
      )}
      {notice && failures[notice] && (
        // A list of problems has the failure as its title; alone, it is the banner's text
        <AlertBanner tone="danger" title={problems.length ? failures[notice] : undefined}>
          {problems.length ? (
            <ProblemList problems={problems} />
          ) : (
            <span role="alert">{failures[notice]}</span>
          )}
        </AlertBanner>
      )}
      {working && (
        <AlertBanner
          tone="warning"
          action={
            <Button
              variant="secondary"
              onClick={() => void navigate(`${base}/edit`, { state: { id: working.id } })}
            >
              {e.openWorking}
            </Button>
          }
        >
          {fill(locale, e.workingExists, { version: working.version })}
        </AlertBanner>
      )}
      {version?.status === "rejected" && version.rejection && (
        <AlertBanner
          tone="warning"
          title={
            version.rejection.by
              ? fill(locale, e.rejectedBy, { name: version.rejection.by.name })
              : e.rejected
          }
        >
          <ul className="list-inside list-disc">
            {version.rejection.notes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </AlertBanner>
      )}
      {version?.approval?.note && (
        <AlertBanner tone="info">
          {fill(locale, e.approvalNote, { note: version.approval.note })}
        </AlertBanner>
      )}
      {readOnly && <AlertBanner tone="info">{lockedWhy}</AlertBanner>}

      {/* Side by side only where the preview has room for the child's tiles */}
      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <PlacementFields
          form={form}
          change={change}
          errors={errors}
          readOnly={readOnly}
          isNew={isNew}
          letters={letters}
          ayat={ayat}
        />
        {version ? (
          <ItemTabs
            token={tokenOf()}
            id={version.id}
            version={tabs}
            open={(other) => (
              <Link
                to={`${base}/edit`}
                state={{ id: other.id }}
                className={`font-bold text-primary underline ${FOCUS_RING}`}
              >
                {fill(locale, t.versions.open, { version: other.version })}
              </Link>
            )}
          />
        ) : (
          <p className="rounded-card bg-surface p-6 text-ink-muted">{t.preview.saveFirst}</p>
        )}
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-3 border-t border-line bg-background/95 px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-card lg:border lg:px-4">
        {(isNew || CHANGEABLE.includes(status)) && (
          <>
            <Button
              variant={isNew ? "primary" : "secondary"}
              loading={busy}
              disabled={!isNew && !dirty}
              onClick={() => void save().then((ok) => ok && version && show("saved"))}
            >
              {e.save}
            </Button>
            {!isNew && (
              <Button loading={busy} onClick={() => void move("submit-review", "submitted")}>
                {e.submit}
              </Button>
            )}
          </>
        )}
        {(status === "in_review" || status === "approved") && !isNew && (
          <Button
            variant="secondary"
            loading={busy}
            onClick={() => void move("withdraw", "withdrawn")}
          >
            {e.withdraw}
          </Button>
        )}
        {status === "approved" && (
          <Button loading={busy} onClick={() => setConfirming("publish")}>
            {e.publish}
          </Button>
        )}
        {status === "published" && (
          <Button loading={busy} onClick={() => void newVersion()}>
            {e.newVersion}
          </Button>
        )}
        {!isNew && ["draft", "rejected", "published"].includes(status) && (
          <Button
            variant="secondary"
            loading={busy}
            onClick={() => setConfirming("archive")}
            className="ms-auto"
          >
            {e.archive}
          </Button>
        )}
      </div>

      {version && confirming && (
        <ConfirmDialog
          action={confirming}
          version={version}
          busy={busy}
          onClose={() => setConfirming(null)}
          onConfirm={() =>
            void (confirming === "publish" ? move("publish", "published") : archive())
          }
        />
      )}
    </>
  );
}

/**
 * "Publish QC-E-4?", "Archive QC-E-4?": what it changes for children, and what would stop it, read
 * from the API before it is asked.
 */
export function ConfirmDialog({
  action,
  version,
  busy,
  onClose,
  onConfirm,
}: {
  action: "publish" | "archive";
  version: PlacementVersion;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const [problems, setProblems] = useState<BankProblem[] | null>(null);
  useEffect(() => {
    let live = true;
    void placementProblems(tokenOf(), version.id).then(
      (result) => live && setProblems(result.ok ? result.data[action] : []),
    );
    return () => {
      live = false;
    };
  }, [version.id, action]);
  const publish = action === "publish";
  return (
    <Dialog
      open
      title={fill(locale, publish ? e.confirmPublish : e.confirmArchive, { code: version.code })}
      closeLabel={e.cancel}
      onClose={() => !busy && onClose()}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {e.cancel}
          </Button>
          <Button loading={busy} disabled={!problems || problems.length > 0} onClick={onConfirm}>
            {publish ? e.publish : e.archive}
          </Button>
        </>
      }
    >
      <p>{publish ? e.publishBody : e.archiveBody}</p>
      {!problems ? (
        <Skeleton className="mt-4 h-10 w-full" />
      ) : (
        problems.length > 0 && (
          <div className="mt-4">
            <AlertBanner tone="danger" title={e.blocked}>
              <ProblemList problems={problems} />
            </AlertBanner>
          </div>
        )
      )}
    </Dialog>
  );
}
