import { useCallback, useEffect, useState } from "react";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { apiRequest, type ApiError } from "@/shared/api/client";
import { changed } from "./support-flags";
import {
  type RecoveryCase,
  type Status,
  type Act,
  base,
  link,
  useText,
  reachable,
} from "@/features/admin/components/recovery/recovery-parts";
import { Steps, Start } from "@/features/admin/components/recovery/recovery-steps";
import { Identity, NewEmail } from "@/features/admin/components/recovery/recovery-identity";
import { Review, Completed, Details } from "@/features/admin/components/recovery/recovery-review";
import { RecoveryHeader, StopDialog } from "@/features/admin/components/recovery/recovery-header";

// Account recovery for a parent (docs/contracts/admin-account-recovery.md). The API decides every
// step; this only shows the case it sends back.

/** Helps a parent who lost their email, step by step. */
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
      <RecoveryHeader
        account={account}
        done={done}
        furthest={furthest}
        open={open}
        found={found}
        busy={busy}
        stop={stop}
        back={back}
      />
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
      {stopping && <StopDialog stop={stop} busy={busy} act={act} go={go} />}
    </>
  );
}
