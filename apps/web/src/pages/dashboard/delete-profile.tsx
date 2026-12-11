import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { type FormEvent, useId, useState } from "react";
import { useNavigate, useRevalidator } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import { confirmsName } from "@/features/children/child-profile";
import { type ChildDetails, deleteChild } from "@/features/children/children-api";
import { CheckIcon, CloseIcon, TrashIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { DashboardDialog } from "./dashboard-dialog";

// "Delete profile" on Child Profile (Figma "Parent Dashboard", section 7: Danger zone and Delete
// confirm; BE-13). Deleting is for good, so the parent types the child's name and ticks that they
// understand before "Delete forever" works. The API checks the name too.

/** Keeps a name in its own direction inside a sentence of the other language. */
const isolate = (text: string) => `⁨${text}⁩`;

export function DeleteProfile({ child }: { child: ChildDetails }) {
  const { dict } = useI18n();
  const t = dict.dashboard.deleteProfile;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const close = () => setOpen(false);

  return (
    // Danger zone: card/radius, an error border, 24px padding and 16px between its parts.
    <section
      aria-labelledby={`${id}-heading`}
      className="flex flex-col items-start gap-4 rounded-card border border-danger bg-surface p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-heading`} className="text-lg leading-6 font-bold text-danger rtl:leading-7">
          {t.heading}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
          {fill(t.body, { child: isolate(child.name) })}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-control items-center gap-2 rounded-button border-2 border-danger px-4 leading-5 font-bold text-danger hover:bg-danger-tint active:bg-danger-tint ${FOCUS_RING}`}
      >
        <TrashIcon />
        {t.heading}
      </button>
      <DashboardDialog
        open={open}
        labelledBy={`${id}-title`}
        width="sm:max-w-[520px]"
        onEscape={deleting ? undefined : close}
      >
        <DeleteForm
          child={child}
          id={id}
          deleting={deleting}
          onDeleting={setDeleting}
          onClose={close}
        />
      </DashboardDialog>
    </section>
  );
}

type DeleteFormProps = {
  child: ChildDetails;
  id: string;
  deleting: boolean;
  onDeleting: (deleting: boolean) => void;
  onClose: () => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function DeleteForm({ child, id, deleting, onDeleting, onClose }: DeleteFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.deleteProfile;
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [typed, setTyped] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = understood && confirmsName(typed, child.name);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const session = getSession();
    if (!ready || session.status !== "signed-in") return;
    onDeleting(true);
    setFailed(false);
    const result = await deleteChild(session.token, child);
    // Not found: already deleted, on another device.
    if (!result.ok && result.error.kind !== "not-found") {
      onDeleting(false);
      return setFailed(true);
    }
    onDeleting(false);
    onClose();
    // The child leaves the sidebar, and the dashboard opens on the first of the others.
    await revalidator.revalidate();
    void navigate(`/${locale}/dashboard`, { replace: true });
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-danger-tint text-danger"
      >
        <TrashIcon className="size-6" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {fill(t.title, { child: isolate(child.name) })}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.lead}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {[t.growth, t.tasks, t.quran].map((item) => (
          <li
            key={item}
            className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink rtl:leading-6"
          >
            <CloseIcon className="size-4 shrink-0 text-danger" />
            {item}
          </li>
        ))}
      </ul>
      <TextField
        id={`${id}-name`}
        // The design writes the name in capitals; Arabic has none.
        label={fill(t.typeName, { name: isolate(child.name.trim().toLocaleUpperCase(locale)) })}
        autoComplete="off"
        dir="auto"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
        <span className="relative grid size-6 shrink-0">
          <input
            type="checkbox"
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
            className={`peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-control bg-surface checked:border-primary checked:bg-primary hover:border-control-hover ${FOCUS_RING}`}
          />
          <CheckIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
        </span>
        {t.understand}
      </label>
      {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      {/* Row: Keep profile takes the space left, 24px, then Delete forever on the error fill. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <Button variant="secondary" className="sm:flex-1" onClick={onClose} disabled={deleting}>
          {t.keep}
        </Button>
        <button
          type="submit"
          disabled={!ready || deleting}
          aria-busy={deleting || undefined}
          className={`inline-flex min-h-control items-center justify-center gap-2 rounded-button bg-danger-fill px-4 leading-5 font-bold text-on-fill hover:brightness-105 disabled:cursor-not-allowed [&:disabled:not([aria-busy=true])]:bg-action-disabled [&:disabled:not([aria-busy=true])]:text-action-disabled-text ${FOCUS_RING}`}
        >
          {deleting ? (
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-current border-e-transparent"
            />
          ) : (
            <TrashIcon />
          )}
          {t.confirm}
        </button>
      </div>
    </form>
  );
}
