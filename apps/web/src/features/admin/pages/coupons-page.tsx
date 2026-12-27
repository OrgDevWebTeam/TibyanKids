import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import {
  COUPON_STATES,
  emptyCoupon,
  getCoupons,
  type Coupon,
  type CouponDraft,
  type CouponList,
  type CouponState,
} from "@/features/admin/utils/coupons";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { ChevronBackIcon, PlusIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { PANEL, type Asking } from "@/features/admin/components/coupons/coupon-look";
import { Ticket } from "@/features/admin/components/coupons/coupon-ticket";
import { NewCoupon } from "@/features/admin/components/coupons/new-coupon";

// Coupons, each made and saved by itself (docs/contracts/admin-coupons.md): a code, how much it
// takes off a payment, who can use it, for how long and for how many families.

/** The coupons. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.admin.coupons;
  const session = useSession();
  if (session.status !== "signed-in") return null;
  return (
    <>
      <PageTitle title={t.title} />
      <header>
        <Link
          to={`/${locale}/admin/subscriptions`}
          className={"inline-flex items-center gap-1 text-sm font-bold text-primary " + FOCUS_RING}
        >
          <ChevronBackIcon className="size-4" />
          {dict.admin.pages.subscriptions}
        </Link>
        <h1 className="text-[2rem] font-bold">{t.title}</h1>
        <p className="text-sm text-ink-muted">{t.subtitle}</p>
      </header>
      <Coupons key={session.account.userId} token={session.token} />
    </>
  );
}

/** The list of the coupons, and the form of a new one. */
function Coupons({ token }: { token: string }) {
  const { dict } = useI18n();
  const t = dict.admin.coupons;
  const [list, load] = useState<CouponList | null>();
  const [revision, refresh] = useState(0);
  const [draft, write] = useState<CouponDraft>();
  const [only, filter] = useState<CouponState>();
  const [asking, ask] = useState<Asking>();

  useEffect(() => {
    let live = true;
    void getCoupons(token).then((result) => {
      if (live) load(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [token, revision]);

  if (!list)
    return list === null ? (
      <AlertBanner tone="danger">
        {t.loadError}{" "}
        <button
          type="button"
          className={"font-bold underline " + FOCUS_RING}
          onClick={() => {
            load(undefined);
            refresh((v) => v + 1);
          }}
        >
          {dict.admin.audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-96 w-full" />
    );

  const shown = only ? list.coupons.filter(({ state }) => state === only) : list.coupons;
  const states = COUPON_STATES.filter((state) => list.coupons.some((item) => item.state === state));
  const change = (coupon: Coupon, action: "turn-off" | "turn-on" | "delete") =>
    ask({
      path: `/coupons/${coupon.id}/${action}`,
      values: {},
      title: t.actions[action],
      summary: <bdi dir="ltr">{coupon.code}</bdi>,
      risk: t.risks[action],
      conflict: t.conflict,
      success: t.done[action],
    });
  return (
    <div className="space-y-6">
      {draft ? (
        <NewCoupon
          draft={draft}
          list={list}
          onChange={write}
          onClose={() => write(undefined)}
          onSave={(values, summary) =>
            ask({
              path: "/coupons",
              values,
              title: t.create,
              summary,
              risk: values.percent === 100 ? t.risks.free : t.risks.create,
              conflict: t.taken,
              success: t.done.create,
            })
          }
        />
      ) : (
        <Button type="button" onClick={() => write(emptyCoupon())}>
          <PlusIcon className="size-5" />
          {t.new}
        </Button>
      )}
      {states.length > 1 && (
        <div role="group" aria-label={t.status} className="flex flex-wrap gap-2">
          {[undefined, ...states].map((state) => (
            <button
              key={state ?? "all"}
              type="button"
              aria-pressed={only === state}
              className={`min-h-9 rounded-full border px-4 text-sm font-bold ${FOCUS_RING} ${
                only === state
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface text-ink-muted hover:text-ink"
              }`}
              onClick={() => filter(state)}
            >
              {state ? t.states[state] : t.all}
            </button>
          ))}
        </div>
      )}
      {list.coupons.length === 0 ? (
        !draft && <p className={`${PANEL} text-center text-ink-muted`}>{t.empty}</p>
      ) : (
        <ul aria-label={t.title} className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((coupon) => (
            <Ticket
              key={coupon.id}
              coupon={coupon}
              timeZone={list.timeZone}
              onAction={(action) => change(coupon, action)}
            />
          ))}
        </ul>
      )}
      {asking && (
        <ReauthDialog
          token={token}
          operations={[{ path: asking.path, values: asking.values }]}
          title={asking.title}
          summary={asking.summary}
          risk={asking.risk}
          conflict={asking.conflict}
          success={asking.success}
          close={() => {
            ask(undefined);
            refresh((v) => v + 1);
          }}
          finish={() => {
            if (asking.path === "/coupons") write(undefined);
            filter(undefined);
            ask(undefined);
            refresh((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
