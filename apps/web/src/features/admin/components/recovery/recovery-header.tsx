import type { Dispatch, SetStateAction } from "react";
import { Button, Dialog } from "@tibyan/ui";
import { CloseIcon } from "@/shared/components/dashboard-icons";
import { shortId } from "@/features/admin/utils/audit-format";
import {
  type RecoveryCase,
  type Act,
  dot,
  useText,
} from "@/features/admin/components/recovery/recovery-parts";

type RecoveryHeaderProps = {
  account: { id: string; name: string | null; email: string };
  done: boolean;
  furthest: number;
  open: boolean;
  found: RecoveryCase | null | undefined;
  busy: boolean;
  stop: Dispatch<SetStateAction<boolean>>;
  back: () => void;
};

/** The case and its account. */
export function RecoveryHeader({
  account,
  done,
  furthest,
  open,
  found,
  busy,
  stop,
  back,
}: RecoveryHeaderProps) {
  const { t, admin } = useText();
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <h1 className="text-[2rem] font-bold">{t.title}</h1>
        <p className="text-sm text-ink-muted">
          <bdi>{account.name ?? shortId(account.id)}</bdi>
          {dot}
          {admin.audit.roles.parent}
          {/* One of the questions, so not in front of the administrator while they ask it */}
          {(done || furthest > 1) && (
            <>
              {dot}
              <bdi>{account.email}</bdi>
            </>
          )}
          {found && (open || done) && (
            <>
              {dot}
              {t.case} <bdi>{found.reference}</bdi>
            </>
          )}
        </p>
      </div>
      {found?.status === "active" ? (
        <Button variant="ghost" disabled={busy} onClick={() => stop(true)}>
          <CloseIcon className="size-5" />
          {t.stop}
        </Button>
      ) : (
        !done && (
          <Button variant="ghost" onClick={back}>
            {t.backToUser}
          </Button>
        )
      )}
    </header>
  );
}

type StopDialogProps = {
  stop: Dispatch<SetStateAction<boolean>>;
  busy: boolean;
  act: Act;
  go: Dispatch<SetStateAction<number | undefined>>;
};

/** Asks before a recovery is stopped. */
export function StopDialog({ stop, busy, act, go }: StopDialogProps) {
  const { t, admin } = useText();
  return (
    <Dialog
      open
      title={t.stop}
      closeLabel={admin.customers.cancel}
      onClose={() => stop(false)}
      actions={
        <>
          <Button variant="ghost" onClick={() => stop(false)}>
            {t.keep}
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              void act("/stop").then(() => {
                stop(false);
                go(1);
              })
            }
          >
            {t.stop}
          </Button>
        </>
      }
    >
      {t.stopHelp}
    </Dialog>
  );
}
