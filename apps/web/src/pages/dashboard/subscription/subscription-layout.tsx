import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet } from "react-router";
import { TriangleAlertIcon } from "@/features/dashboard/dashboard-icons";
import {
  type Billing,
  type Catalog,
  getBilling,
  getCatalog,
} from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { useDashboard } from "../dashboard-context";
import { type BillingContext, CARD_CLASS, Heading } from "./parts";

// The family's plan for every Subscription page: read once, and kept after each change, because
// the API answers every change with the whole account.

type State =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; billing: Billing; catalog: Catalog };

export function Component() {
  const t = useI18n().dict.subscription;
  const { kids } = useDashboard();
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

  if (context) return <Outlet context={context} />;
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
