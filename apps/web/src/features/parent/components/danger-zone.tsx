import { AlertBanner, Button } from "@tibyan/ui";
import { type FormEvent, type ReactNode, useState } from "react";
import { CheckIcon, CloseIcon, TrashIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { DANGER_BUTTON } from "@/shared/components/dashboard-dialog";

// The design's Danger zone and its confirm pop-up (Figma "Parent Dashboard", section 7), shared by
// Remove child on Child Profile and Delete account on Parent Profile (Osama, 15/12).

type DangerZoneProps = {
  id: string;
  heading: string;
  body: string;
  onOpen: () => void;
  /** The confirm pop-up. */
  children: ReactNode;
};

/** Danger zone: card/radius, an error border, 24px padding and 16px between its parts. */
export function DangerZone({ id, heading, body, onOpen, children }: DangerZoneProps) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="flex flex-col items-start gap-4 rounded-card border border-danger bg-surface p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-heading`} className="text-lg leading-6 font-bold text-danger rtl:leading-7">
          {heading}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">{body}</p>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className={`inline-flex min-h-control items-center gap-2 rounded-button border-2 border-danger px-4 leading-5 font-bold text-danger hover:bg-danger-tint active:bg-danger-tint ${FOCUS_RING}`}
      >
        <TrashIcon />
        {heading}
      </button>
      {children}
    </section>
  );
}

type ConfirmDeleteFormProps = {
  id: string;
  title: string;
  lead: string;
  /** What is deleted. */
  items: string[];
  understandLabel: string;
  keepLabel: string;
  confirmLabel: string;
  /** Why the last try failed. */
  failure?: string;
  /** The field below is filled in; the red button also waits for the tick. */
  ready: boolean;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  /** The field that confirms: the child's name, or the parent's password. */
  children: ReactNode;
};

/** The confirm pop-up's content. Deleting is for good, so the red button waits for both checks. */
export function ConfirmDeleteForm({
  id,
  title,
  lead,
  items,
  understandLabel,
  keepLabel,
  confirmLabel,
  failure,
  ready,
  deleting,
  onClose,
  onConfirm,
  children,
}: ConfirmDeleteFormProps) {
  const [understood, setUnderstood] = useState(false);
  const allowed = ready && understood && !deleting;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (allowed) void onConfirm();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-danger-tint text-danger"
      >
        <TrashIcon className="size-6" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {title}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{lead}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item}
            className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink rtl:leading-6"
          >
            <CloseIcon className="size-4 shrink-0 text-danger" />
            {item}
          </li>
        ))}
      </ul>
      {children}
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
        {understandLabel}
      </label>
      {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
      {/* Row, in the middle: Keep, 24px, then the red button on the error fill. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-center sm:gap-6">
        <Button variant="secondary" onClick={onClose} disabled={deleting}>
          {keepLabel}
        </Button>
        <button
          type="submit"
          disabled={!allowed}
          aria-busy={deleting || undefined}
          className={DANGER_BUTTON}
        >
          {deleting ? (
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-current border-e-transparent"
            />
          ) : (
            <TrashIcon />
          )}
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}
