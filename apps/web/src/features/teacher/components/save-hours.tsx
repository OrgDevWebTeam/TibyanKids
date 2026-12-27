import type { ReactNode } from "react";
import { Button } from "@tibyan/ui";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";

type SaveHoursProps = {
  status: ReactNode;
  changes: number;
  discard: () => void;
  busy: boolean;
  savedAt: Date | undefined;
  save: () => Promise<void>;
};

/** Saves or undoes the changed hours. */
export function SaveHours({ status, changes, discard, busy, savedAt, save }: SaveHoursProps) {
  const { dict } = useI18n();
  const t = dict.teacher.availability;
  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4 md:flex-row md:items-center">
      <p role="status" className="leading-6 font-medium md:flex-1">
        {status}
      </p>
      {changes > 0 && (
        <Button
          variant="ghost"
          onClick={discard}
          disabled={busy}
          className="order-last md:order-none"
        >
          {t.discard}
        </Button>
      )}
      {changes === 0 && savedAt ? (
        // Button · Save availability, Saved: a success fill with a check until the next change.
        <p className="inline-flex min-h-control items-center gap-2 rounded-button bg-success-fill px-6 leading-button font-bold text-on-fill">
          <CheckIcon className="size-5" />
          {t.saved}
        </p>
      ) : (
        <Button
          onClick={() => void save()}
          disabled={changes === 0}
          loading={busy}
          className="w-full md:w-auto"
        >
          {t.save}
        </Button>
      )}
    </div>
  );
}
