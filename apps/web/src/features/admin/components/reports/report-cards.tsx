import type { Dispatch, SetStateAction } from "react";
import type { Row, Activity } from "@/features/admin/components/reports/report-parts";
import { Button, Dialog } from "@tibyan/ui";
import { field } from "@/features/admin/components/customers/action-fields";
import {
  CheckIcon,
  CloseIcon,
  LockIcon,
  TriangleAlertIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/frame-look";
import { NOTE_MAX, type Detail, panel, dot, useText } from "./report-parts";

type ReportTextProps = {
  report: Row & {
    version: number;
    description: string | null;
    reason: "inappropriate" | "incorrect" | "not_for_age" | "other" | null;
    note: string | null;
    activity: Activity[];
  };
};

/** What was reported. */
export function ReportText({ report }: ReportTextProps) {
  const { t, type } = useText();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t.what}</h2>
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid h-20 w-28 place-items-center rounded-control bg-surface-muted text-primary">
          <TriangleAlertIcon className="size-7" />
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <strong className="block text-base">
            <bdi>{report.subject ?? t.removed}</bdi>
          </strong>
          <span className="text-ink-muted">
            <bdi>{type(report)}</bdi>
          </span>
        </div>
      </div>
    </section>
  );
}

type ReportHistoryProps = {
  report: Row & {
    version: number;
    description: string | null;
    reason: "inappropriate" | "incorrect" | "not_for_age" | "other" | null;
    note: string | null;
    activity: Activity[];
  };
};

/** What the admins did with it. */
export function ReportHistory({ report }: ReportHistoryProps) {
  const { t, time } = useText();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t.activity}</h2>
      <ul className="space-y-4">
        {report.activity.map((item, i) => (
          <li key={i} className="flex items-center gap-3">
            <Avatar name={item.by ?? t.system} size="top" letters={2} />
            <div>
              <strong className="block">
                {t.events[item.kind]} {item.to && <bdi>{item.to}</bdi>}
              </strong>
              <span className="text-ink-muted">
                {item.by && (
                  <>
                    <bdi>{item.by}</bdi>
                    {dot}
                  </>
                )}
                {time(item.at)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type ReportActionsProps = {
  act: (action: "assign" | "resolve" | "dismiss", body?: object) => Promise<void>;
  selected: string;
  choose: Dispatch<SetStateAction<string | undefined>>;
  report: Row & {
    version: number;
    description: string | null;
    reason: "inappropriate" | "incorrect" | "not_for_age" | "other" | null;
    note: string | null;
    activity: Activity[];
  };
  data: Detail;
  owned: string;
  busy: boolean;
  dismiss: Dispatch<SetStateAction<boolean>>;
  note: string;
  write: Dispatch<SetStateAction<string>>;
};

/** Who handles it, and how it ends. */
export function ReportActions({
  act,
  selected,
  choose,
  report,
  data,
  owned,
  busy,
  dismiss,
  note,
  write,
}: ReportActionsProps) {
  const { t, admin, n, name } = useText();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t.actions}</h2>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void act("assign", { owner: selected });
        }}
      >
        <label className="font-bold">
          {t.assignTo}
          <select
            className={field}
            value={selected}
            onChange={(e) => choose(e.target.value)}
            required
          >
            <option value="" disabled>
              {admin.flags.unassigned}
            </option>
            {report.assignedTo && !data.owners.some((o) => o.id === owned) && (
              <option value={owned} disabled>
                {name(report.assignedTo) + " " + admin.customers.unavailable}
              </option>
            )}
            {data.owners.map((person) => (
              <option key={person.id} value={person.id}>
                {name(person)}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="submit"
          variant="secondary"
          disabled={busy || !selected || selected === owned}
        >
          <UserIcon className="size-5" />
          {t.assign}
        </Button>
      </form>
      <Button variant="ghost" fullWidth disabled={busy} onClick={() => dismiss(true)}>
        <CloseIcon className="size-4" />
        {t.dismiss}
      </Button>
      <form
        className="grid gap-3 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void act("resolve", { note: note.trim() });
        }}
      >
        <label className="font-bold">
          {admin.flags.resolution}
          <textarea
            className={field}
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            aria-describedby="note-help"
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy || !note.trim()}>
          <CheckIcon className="size-5" />
          {t.resolve}
        </Button>
        <p id="note-help" className="flex items-center gap-1 text-xs text-ink-muted">
          <LockIcon className="size-4 shrink-0" />
          {note.trim() ? t.private + " " + n(note.length) + " / " + n(NOTE_MAX) : t.needNote}
        </p>
      </form>
    </section>
  );
}

type DismissDialogProps = {
  dismiss: Dispatch<SetStateAction<boolean>>;
  busy: boolean;
  act: (action: "assign" | "resolve" | "dismiss", body?: object) => Promise<void>;
};

/** Asks before a report is put aside. */
export function DismissDialog({ dismiss, busy, act }: DismissDialogProps) {
  const { t, admin } = useText();
  return (
    <Dialog
      open
      title={t.dismissAsk}
      closeLabel={admin.customers.cancel}
      onClose={() => dismiss(false)}
      actions={
        <>
          <Button variant="ghost" onClick={() => dismiss(false)}>
            {admin.customers.cancel}
          </Button>
          <Button disabled={busy} onClick={() => void act("dismiss")}>
            {t.dismiss}
          </Button>
        </>
      }
    >
      {t.dismissHelp}
    </Dialog>
  );
}
