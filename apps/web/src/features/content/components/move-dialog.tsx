import { Button } from "@tibyan/ui";
import { useEffect, useId, useRef } from "react";
import { useI18n } from "@/shared/i18n/locale-data";

type MoveDialogProps = {
  to: string;
  body: string;
  /** The button; "Continue" without one. */
  go?: string;
  busy?: boolean;
  onClose: () => void;
  onMove: () => void;
};

/** "Move to Faith planet?": children keep it where it is until a Review admin approves the move. */
export function MoveDialog({ to, body, go, busy, onClose, onMove }: MoveDialogProps) {
  const t = useI18n().dict.contentAdmin.planets;
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      className="mx-auto mt-[14vh] w-[calc(100%-2rem)] max-w-[480px] rounded-[24px] border-0 bg-surface p-0 text-ink backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={id} className="text-xl leading-7 font-bold">
          {t.moveTitle.replace("{planet}", to)}
        </h2>
        <p className="leading-6 text-ink">{body}</p>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => ref.current?.close()}>
            {t.cancel}
          </Button>
          <Button onClick={onMove} disabled={busy} aria-busy={busy}>
            {go ?? t.moveGo}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
