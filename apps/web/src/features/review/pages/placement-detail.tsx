import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useId, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { formOf } from "@/features/content/utils/placement-form";
import {
  PLACEMENT_NOTE_MAX,
  approvePlacementItem,
  loadPlacementItem,
  movePlacementItem,
  problemsIn,
  rejectPlacementItem,
  wroteIt,
  type BankProblem,
  type PlacementVersion,
} from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";
import { ConfirmDialog, useChoices } from "@/features/content/pages/placement-editor-page";
import { PlacementFields } from "@/features/content/components/placement-fields";
import { ItemTabs, ProblemList } from "@/features/content/components/placement-parts";
import { ApprovalLine, StatusTag, fill } from "@/features/content/components/placement-look";
import { field } from "@/features/review/components/controls";
import { useReview } from "./review-layout";

// A placement item's review (docs/contracts/placement-items.md): the version as written, its
// preview as the child sees it and its history, and the decision. Nobody approves a version they
// wrote or edited; any reviewer may publish an approved one. The id travels in the link's state.

export function Component() {
  const id = (useLocation().state as { id?: string } | null)?.id;
  return id && /^[a-f0-9]{24}$/i.test(id) ? (
    <Detail key={id} id={id} />
  ) : (
    <Navigate to="../placement" replace />
  );
}

type Outcome = "approved" | "rejected" | "published" | "denied" | "failed";

function Detail({ id }: { id: string }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const { token, refresh } = useReview();
  const session = useSession();
  const me = session.status === "signed-in" ? session.account.userId : undefined;
  const [loaded, setLoaded] = useState<ApiResult<{ item: PlacementVersion }>>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [problems, setProblems] = useState<BankProblem[]>([]);
  const [publishing, setPublishing] = useState(false);

  const read = useCallback(() => {
    void loadPlacementItem(token, id).then(setLoaded);
  }, [token, id]);
  useEffect(read, [read]);

  const version = loaded?.ok ? loaded.data.item : null;
  const form = version ? formOf(version) : null;
  const { letters, ayat } = useChoices(form?.kind ?? "reading_prompt");

  async function decide(
    send: () => Promise<ApiResult<{ item: PlacementVersion }>>,
    done: Outcome,
  ): Promise<boolean> {
    setBusy(true);
    setProblems([]);
    const result = await send();
    setBusy(false);
    setPublishing(false);
    if (!result.ok) {
      setProblems(problemsIn(result.error.body));
      setOutcome(result.error.status === 403 ? "denied" : "failed");
      return false;
    }
    setLoaded({ ok: true, data: result.data });
    setOutcome(done);
    setRevision((n) => n + 1);
    refresh();
    return true;
  }

  if (!loaded) return <Skeleton className="h-96 w-full rounded-card" />;
  if (!version || !form) {
    return (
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
    );
  }

  const done: Partial<Record<Outcome, string>> = {
    approved: t.review.approvedDone,
    rejected: t.review.rejectedDone,
    published: t.editor.published,
  };
  const base = `/${locale}/review/placement`;
  return (
    <>
      <PageTitle title={version.code} />
      <Link to={base} className={`self-start font-bold text-primary underline ${FOCUS_RING}`}>
        {t.editor.back}
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold text-ink">
          <bdi>{version.code}</bdi>
        </h1>
        <span className="text-ink-muted">
          {fill(locale, t.editor.version, { version: version.version })}
        </span>
        <StatusTag status={version.status} />
      </header>
      <p className="text-ink-muted">{t.kinds[form.kind]}</p>
      <ApprovalLine version={version} details />

      {outcome && done[outcome] && (
        <AlertBanner tone="success">
          <span role="status">{done[outcome]}</span>
        </AlertBanner>
      )}
      {(outcome === "denied" || outcome === "failed") && (
        <AlertBanner tone="danger" title={problems.length ? t.editor.blocked : undefined}>
          {problems.length ? (
            <ProblemList problems={problems} />
          ) : (
            <span role="alert">{outcome === "denied" ? t.review.denied : t.editor.conflict}</span>
          )}
        </AlertBanner>
      )}

      {/* The decision, then the preview, then the item as written; side by side where wide */}
      <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 2xl:col-start-1 2xl:row-start-1">
          <Decision
            version={version}
            mine={wroteIt(version, me)}
            busy={busy}
            onApprove={(note) => decide(() => approvePlacementItem(token, id, note), "approved")}
            onReject={(notes) => decide(() => rejectPlacementItem(token, id, notes), "rejected")}
            onPublish={() => setPublishing(true)}
          />
        </div>
        <div className="min-w-0 2xl:col-start-2 2xl:row-span-2 2xl:row-start-1">
          <ItemTabs
            token={token}
            id={version.id}
            version={revision}
            open={(other) => (
              <Link
                to={`${base}/detail`}
                state={{ id: other.id }}
                className={`font-bold text-primary underline ${FOCUS_RING}`}
              >
                {fill(locale, t.versions.open, { version: other.version })}
              </Link>
            )}
          />
        </div>
        <div className="min-w-0 2xl:col-start-1 2xl:row-start-2">
          <PlacementFields
            form={form}
            change={() => undefined}
            errors={{}}
            readOnly
            isNew={false}
            letters={letters}
            ayat={ayat}
          />
        </div>
      </div>

      {publishing && (
        <ConfirmDialog
          action="publish"
          version={version}
          busy={busy}
          onClose={() => setPublishing(false)}
          onConfirm={() => void decide(() => movePlacementItem(token, id, "publish"), "published")}
        />
      )}
    </>
  );
}

/**
 * The reviewer's decision: approve with a note or ask for changes with notes, for a version in
 * review; publish, or ask for changes, once approved. Off for a version the reviewer wrote.
 */
export function Decision({
  version,
  mine,
  busy,
  onApprove,
  onReject,
  onPublish,
}: {
  version: Pick<PlacementVersion, "code" | "status">;
  /** The reviewer wrote or edited this version. */
  mine: boolean;
  busy: boolean;
  onApprove: (note: string) => Promise<boolean>;
  onReject: (notes: string[]) => Promise<boolean>;
  onPublish: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin.review;
  const e = dict.placementAdmin.editor;
  const id = useId();
  const [asking, setAsking] = useState<"approve" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState("");
  const [needNotes, setNeedNotes] = useState(false);
  const written = notes
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.slice(0, PLACEMENT_NOTE_MAX));
  const inReview = version.status === "in_review";
  const approved = version.status === "approved";

  async function confirm() {
    const ok = asking === "approve" ? await onApprove(note) : await onReject(written);
    if (ok) {
      setAsking(null);
      setNote("");
      setNotes("");
    } else setAsking(null);
  }

  return (
    <section className="flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6">
      <h2 className="text-xl font-bold text-ink">{t.decision}</h2>
      {!inReview && !approved ? (
        <p className="text-ink-muted">{t.notInReview}</p>
      ) : (
        <>
          {mine && inReview && <AlertBanner tone="info">{t.yours}</AlertBanner>}
          <label htmlFor={id} className="leading-6 font-bold text-ink">
            {t.notes}
          </label>
          <textarea
            id={id}
            rows={4}
            value={notes}
            disabled={busy}
            aria-invalid={needNotes || undefined}
            aria-describedby={needNotes ? id + "-error" : undefined}
            onChange={(event) => {
              setNotes(event.target.value);
              setNeedNotes(false);
            }}
            className={field + " aria-invalid:border-danger"}
          />
          {needNotes && (
            <p id={id + "-error"} role="alert" className="text-sm text-danger">
              {t.notesNeeded}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            {inReview && (
              <Button disabled={busy || mine} onClick={() => setAsking("approve")}>
                {t.approve}
              </Button>
            )}
            {approved && (
              <Button disabled={busy} onClick={onPublish}>
                {t.publish}
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                if (!written.length) setNeedNotes(true);
                else setAsking("reject");
              }}
            >
              {t.reject}
            </Button>
          </div>
        </>
      )}

      {asking && (
        <Dialog
          open
          title={fill(locale, asking === "approve" ? t.approveTitle : t.rejectTitle, {
            code: version.code,
          })}
          closeLabel={e.cancel}
          onClose={() => !busy && setAsking(null)}
          actions={
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setAsking(null)}>
                {e.cancel}
              </Button>
              <Button loading={busy} onClick={() => void confirm()}>
                {asking === "approve" ? t.approve : t.reject}
              </Button>
            </>
          }
        >
          {asking === "approve" ? (
            <div className="flex flex-col gap-3">
              <p>{t.approveBody}</p>
              <label className="flex flex-col gap-1 font-bold text-ink">
                {t.note}
                <textarea
                  rows={3}
                  maxLength={PLACEMENT_NOTE_MAX}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className={field + " font-normal"}
                />
              </label>
            </div>
          ) : (
            <ul className="list-inside list-disc">
              {written.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </section>
  );
}
