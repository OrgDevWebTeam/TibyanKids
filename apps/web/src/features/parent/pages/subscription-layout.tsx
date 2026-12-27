import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { TriangleAlertIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { type Billing, type Catalog, getBilling, getCatalog } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import {
  type BillingContext,
  CARD_CLASS,
  Heading,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";

// The family's plan for every Subscription page: read once, and kept after each change, because
// the API answers every change with the whole account.

type State =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; billing: Billing; catalog: Catalog };

/** Reads the billing for the subscription pages. */
export function Component() {
  const t = useI18n().dict.subscription;
  const { allKids: kids } = useDashboard();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    const [billing, catalog] = await Promise.all([getBilling(), getCatalog()]);
    setState(
      billing.ok && catalog.ok
        ? { status: "ready", billing: billing.data, catalog: catalog.data }
        : { status: "failed" },
    );
  }, []);
  useEffect(() => void load(), [load]);

  const keep = useCallback((billing: Billing) => {
    setState((current) => (current.status === "ready" ? { ...current, billing } : current));
  }, []);
  const context = useMemo<BillingContext | undefined>(
    () =>
      state.status === "ready"
        ? { billing: state.billing, catalog: state.catalog, kids, keep }
        : undefined,
    [state, kids, keep],
  );

  if (context) {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 lg:gap-8">
        {context.billing.subscription && <Tabs />}
        <Outlet context={context} />
      </div>
    );
  }
  return (
    <>
      <Heading title={t.title} intro={t.intro} />
      {state.status === "failed" ? (
        <section role="alert" className={`${CARD_CLASS} items-center py-12 text-center`}>
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-full bg-danger-tint text-danger"
          >
            <TriangleAlertIcon className="size-7" />
          </span>
          <div className="flex max-w-md flex-col gap-2">
            <h2 className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
              {t.overview.errorTitle}
            </h2>
            <p className="leading-6 font-medium text-ink-muted rtl:leading-7">
              {t.overview.errorBody}
            </p>
          </div>
          <Button
            onClick={() => {
              setState({ status: "loading" });
              void load();
            }}
          >
            {t.tryAgain}
          </Button>
        </section>
      ) : (
        <>
          <Skeleton className="h-80 w-full rounded-card" />
          <Skeleton className="h-64 w-full rounded-card" />
        </>
      )}
    </>
  );
}

/** The sections of a family with a plan. Building a plan, paying and cancelling have none. */
function Tabs() {
  const t = useI18n().dict.subscription;
  const home = useSubscriptionHome();
  const { pathname } = useLocation();
  const tabs = [
    { to: home, label: t.tabs.overview },
    { to: `${home}/plans`, label: t.tabs.plans },
    { to: `${home}/payment-methods`, label: t.methods.title },
    { to: `${home}/receipts`, label: t.receipts.title },
  ];
  if (!tabs.some(({ to }) => to === pathname.replace(/\/$/, ""))) return null;
  return (
    <nav aria-label={t.title} className="overflow-x-auto border-b border-line">
      <ul className="flex min-w-max gap-2">
        {tabs.map(({ to, label }) => (
          <li key={to}>
            <NavLink
              to={to}
              end
              className={({ isActive }) =>
                `flex min-h-12 items-center rounded-t-lg border-b-[3px] px-4 leading-6 font-bold -outline-offset-2! ${FOCUS_RING} ${
                  isActive
                    ? "border-primary text-link"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`
              }
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
