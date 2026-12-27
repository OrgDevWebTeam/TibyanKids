import { useCallback, useEffect, useState } from "react";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { CloseIcon } from "@/shared/components/dashboard-icons";
import { apiRequest, type ApiError } from "@/shared/api/client";
import { shortId } from "@/features/admin/utils/audit-format";
import { changed } from "./support-flags";
import {
  type RecoveryCase,
  type Status,
  type Act,
  base,
  link,
  dot,
  useText,
  reachable,
} from "@/features/admin/components/recovery/recovery-parts";
import { Steps, Start } from "@/features/admin/components/recovery/recovery-steps";
import { Identity, NewEmail } from "@/features/admin/components/recovery/recovery-identity";
import { Review, Completed, Details } from "@/features/admin/components/recovery/recovery-review";

// Account recovery for a parent (docs/contracts/admin-account-recovery.md). The API decides every
// step; this only shows the case it sends back.

export function AccountRecovery({
  token,
  userId,
  flagId,
  back,
}: {
  token: string;
  userId: string;
  flagId?: string;
  back: () => void;
}) {
  const { t, admin } = useText();
  const [loaded, set] = useState<{ at: number; data: Status | null }>();
  const [revision, refresh] = useState(0);
  const [busy, send] = useState(false);
  const [problem, fail] = useState<string>();
  const [stopping, stop] = useState(false);
  const [again, restart] = useState(false);
  // The step on the screen. The case says how far it may go.
  const [at, go] = useState<number>();
  useEffect(() => {
    let live = true;
    void apiRequest<Status>(base + "?userId=" + userId, { token }).then((r) => {
      if (!live) return;
      set({ at: Date.now(), data: r.ok ? r.data : null });
      // Opens where the case is. After that only the administrator moves on.
      if (r.ok) go((step) => step ?? reachable(r.data.case));
    });
    return () => {
      live = false;
    };
  }, [token, userId, revision]);
  const explain = useCallback(
    (e: ApiError) =>
      e.code && Object.hasOwn(t.errors, e.code)
        ? t.errors[e.code as keyof typeof t.errors]
        : e.kind === "invalid"
          ? admin.customers.invalid
          : t.errors.unknown,
    [t, admin],
  );
  const data = loaded?.data;
  const found = data?.case;
  const open = found?.status === "active";

  const post = async (path: string, body: Record<string, unknown>) => {
    if (busy) return null;
    send(true);
    fail(undefined);
    const result = await apiRequest<{ case: RecoveryCase; matched?: boolean }>(base + path, {
      token,
      method: "POST",
      body,
    });
    send(false);
    if (!result.ok) {
      fail(explain(result.error));
      refresh((v) => v + 1);
      return null;
    }
    set((old) =>
      old?.data ? { at: Date.now(), data: { ...old.data, case: result.data.case } } : old,
    );
    return result.data;
  };
  const act: Act = (path, body = {}) =>
    found
      ? post("/" + found.id + path, { version: found.version, ...body })
      : Promise.resolve(null);

  if (!data)
    return data === null ? (
      <AlertBanner tone="danger">
        {t.loadError}
        <button className={"ms-3 " + link} onClick={() => refresh((v) => v + 1)}>
          {admin.audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-96" />
    );

  const done = found?.status === "completed" && !again;
  const furthest = reachable(found);
  const shown = done ? 5 : Math.min(at ?? furthest, furthest);
  const account = data.account;
  return (
    <>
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
            {(open || done) && (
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
      <Steps at={shown} />
      {problem && (
        <AlertBanner tone="danger">
          <span>{problem}</span>
        </AlertBanner>
      )}
      <div className="grid items-start gap-5 text-sm lg:grid-cols-[minmax(0,2.3fr)_minmax(260px,1fr)]">
        {done ? (
          <Completed found={found} back={back} again={() => restart(true)} />
        ) : !open ? (
          <Start
            status={data}
            busy={busy}
            submit={(values) => {
              go(1);
              void post("", { userId, ...(flagId ? { flagId } : {}), ...values }).then(
                (r) => r && restart(false),
              );
            }}
          />
        ) : shown === 1 ? (
          <Identity
            found={found}
            busy={busy}
            act={act}
            stop={() => stop(true)}
            next={() => go(2)}
          />
        ) : shown === 2 ? (
          <NewEmail found={found} busy={busy} act={act} back={() => go(1)} next={() => go(3)} />
        ) : (
          <Review
            token={token}
            found={found}
            busy={busy}
            back={() => go(2)}
            settled={() => {
              changed();
              refresh((v) => v + 1);
            }}
          />
        )}
        {(open || done) && <Details found={found} />}
      </div>
      {stopping && (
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
      )}
    </>
  );
}
