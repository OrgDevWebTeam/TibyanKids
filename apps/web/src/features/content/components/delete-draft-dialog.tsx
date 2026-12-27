import { Button } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import { deleteDraft } from "@/features/content/utils/content-list";
import { CircleXIcon, CloseIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

// "Delete this draft?" (tibyan v2, "content admin" · 13 · Drafts, 434-166010): the draft's title,
// "and its files are removed. You can't undo this.", Cancel and Delete draft. A story goes with its
// draft missions (docs/contracts/content-drafts.md).

/** Asks before a draft is deleted. */
export function DeleteDraftDialog({
  draft,
  onClose,
  onDeleted,
}: {
  draft: { id: string; title: string };
  onClose: () => void;
  onDeleted: () => void;
}) {
  const d = useI18n().dict.contentAdmin.drafts;
  return (
    <RemoveDialog
      words={{
        title: d.deleteTitle,
        body: d.deleteBody.replace("{title}", draft.title),
        button: d.deleteButton,
        failed: d.deleteFailed,
      }}
      run={(token) => deleteDraft(token, draft.id)}
      onClose={onClose}
      onDone={onDeleted}
    />
  );
}

/** Asks before something is removed for good; Planets Content removes published lessons with it. */
export function RemoveDialog({
  words,
  run,
  onClose,
  onDone,
}: {
  words: { title: string; body: string; button: string; failed: string };
  run: (token: string) => Promise<ApiResult<unknown>>;
  onClose: () => void;
  onDone: () => void;
}) {
  const { dict } = useI18n();
  const d = dict.contentAdmin.drafts;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function remove() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    setFailed(false);
    const result = await run(session.token);
    setBusy(false);
    if (result.ok) onDone();
    else setFailed(true);
  }

  return (
    // The backdrop closes the dialog, as Escape does.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) ref.current?.close();
      }}
      className={[
        "mx-auto mt-[14vh] w-[calc(100%-2rem)] max-w-[440px] rounded-[24px] border-0 bg-surface p-0 text-ink",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
      ].join(" ")}
    >
      <div className="flex flex-col gap-4 p-6">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-danger-tint">
            <CircleXIcon className="size-4 text-danger" />
          </span>
          <h2 id={titleId} className="flex-1 text-xl leading-7 font-bold">
            {words.title}
          </h2>
          <button
            type="button"
            aria-label={d.close}
            disabled={busy}
            onClick={() => ref.current?.close()}
            className={`grid size-10 shrink-0 place-items-center rounded-full text-primary hover:bg-background ${FOCUS_RING}`}
          >
            <CloseIcon className="size-5" />
          </button>
        </div>
        <p id={bodyId} className="text-sm leading-5 font-medium text-ink">
          {words.body}
        </p>
        {failed && (
          <p role="alert" className="text-sm leading-5 font-medium text-danger">
            {words.failed}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="ghost" disabled={busy} onClick={() => ref.current?.close()}>
            {d.cancel}
          </Button>
          <Button aria-busy={busy} disabled={busy} onClick={() => void remove()}>
            {words.button}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
