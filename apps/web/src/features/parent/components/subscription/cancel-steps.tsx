import { Button, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import { Link, useNavigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import {
  CheckIcon,
  CircleCheckIcon,
  CircleXIcon,
  LayoutDashboardIcon,
  PauseIcon,
} from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import { longDay, planName, includedIn, itemText } from "@/shared/utils/plans";
import { type Subscription, resumePlan } from "@/shared/api/subscription-api";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { leaveFlash } from "@/features/parent/utils/flash";
import {
  ActionFailed,
  CARD_CLASS,
  DANGER_LINK,
  Heading,
  Rows,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { PauseDialog } from "./pause-dialog";

/** Nothing is paid for the time now, so cancelling ends the plan at once (as the API does). */
export const endsNow = ({ status }: Subscription) => status === "past_due" || status === "paused";

/** Which step of cancelling this is. */
export function Step({ number, children }: { number: 1 | 2; children: ReactNode }) {
  const t = useI18n().dict.subscription;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm leading-[22px] font-bold text-link">
        {fill(t.cancel.step, { step: String(number) })}
      </p>
      <div aria-hidden="true" className="mb-4 flex gap-2">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded-full ${step <= number ? "bg-primary" : "bg-raised"}`}
          />
        ))}
      </div>
      {children}
    </div>
  );
}

/** What the family loses when the plan ends. */
export function WhatEnds({ plan: current, onNext }: { plan: Subscription; onNext: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const c = t.cancel;
  const { catalog } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const [pausing, setPausing] = useState(false);
  const { plan, periodEnd, status, pausesAt } = current;
  const now = endsNow(current);
  const ends = [
    ...(plan.items
      ? plan.items
          .filter(({ kind }) => kind !== "children" && kind !== "unlimited_children")
          .map((item) => itemText(locale, t, item))
      : // The first line is the children
        includedIn(locale, t, plan).slice(1)),
    c.tasks,
  ];
  const smaller = catalog.plans
    .filter((item) => item.monthlyCents < plan.monthlyCents)
    .sort((a, b) => a.monthlyCents - b.monthlyCents)[0];
  const offers = [
    status === "active" && !pausesAt
      ? {
          key: "pause",
          Icon: PauseIcon,
          title: c.pauseTitle,
          body: c.pauseBody,
          action: (
            <Button variant="secondary" onClick={() => setPausing(true)}>
              {c.pauseOpen}
            </Button>
          ),
        }
      : undefined,
    smaller && !pausesAt
      ? {
          key: "smaller",
          Icon: LayoutDashboardIcon,
          title: c.smallerTitle,
          body: fill(smaller.children > 0 ? c.smallerBody : c.smallerPrice, {
            plan: planName(locale, t, smaller),
            amount: formatMoney(locale, smaller.monthlyCents, false),
            children: plural(locale, smaller.children, t.features.children),
          }),
          action: (
            <Link to={`${home}/plans`} className={buttonClasses("secondary")}>
              {c.seePlans}
            </Link>
          ),
        }
      : undefined,
  ].filter((offer) => offer !== undefined);

  return (
    <>
      <Step number={1}>
        <Heading title={c.title} intro={c.intro} />
      </Step>
      <section aria-labelledby={id} className={CARD_CLASS}>
        <h2 id={id} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
          {now ? c.endsNow : fill(c.endsOn, { date: longDay(locale, periodEnd) })}
        </h2>
        <ul className="flex flex-col gap-3">
          {ends.map((line) => (
            <li key={line} className="flex gap-3 leading-6 font-medium text-ink rtl:leading-7">
              <CircleXIcon className="mt-0.5 size-5 shrink-0 text-ink-muted" />
              {line}
            </li>
          ))}
        </ul>
        <p className="flex gap-3 rounded-2xl bg-success-tint p-4 leading-6 font-medium text-ink rtl:leading-7">
          <CheckIcon className="mt-0.5 size-5 shrink-0 text-success" />
          {now ? c.saved : c.until}
        </p>
      </section>
      {offers.length > 0 && (
        <section aria-labelledby={`${id}-could`} className="flex flex-col gap-4">
          <h2 id={`${id}-could`} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
            {c.could}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {offers.map((offer) => (
              <div
                key={offer.key}
                className="flex flex-col items-start gap-4 rounded-card border border-line bg-surface p-6"
              >
                <span
                  aria-hidden="true"
                  className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"
                >
                  <offer.Icon className="size-5" />
                </span>
                <div className="flex flex-1 flex-col gap-1">
                  <h3 className="leading-6 font-bold text-ink">{offer.title}</h3>
                  <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{offer.body}</p>
                </div>
                {offer.action}
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link to={home} className={buttonClasses()}>
          {c.keep}
        </Link>
        <button type="button" onClick={onNext} className={DANGER_LINK}>
          {c.next}
        </button>
      </div>
      <PauseDialog plan={current} open={pausing} onClose={() => setPausing(false)} />
    </>
  );
}

/** The plan was cancelled. */
export function Done({ before }: { before: Subscription }) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const c = t.cancel;
  const { keep } = useBilling();
  const home = useSubscriptionHome();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const now = endsNow(before);
  const date = longDay(locale, before.periodEnd);

  async function resume() {
    setBusy(true);
    setFailed(false);
    const result = await resumePlan();
    setBusy(false);
    if (!result.ok) return setFailed(true);
    keep(result.data);
    const next = result.data.subscription;
    if (next?.nextPaymentAt) {
      leaveFlash({
        title: t.overview.backTitle,
        body: fill(t.overview.backBody, {
          amount: formatMoney(locale, next.nextPaymentCents ?? 0),
          date: longDay(locale, next.nextPaymentAt),
        }),
      });
    }
    void navigate(home);
  }

  return (
    <section className={`${CARD_CLASS} mx-auto w-full max-w-xl`}>
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center self-center rounded-full bg-secondary text-primary"
      >
        <CircleCheckIcon className="size-7" />
      </span>
      <div role="status" className="flex flex-col items-center text-center">
        <Heading title={c.doneTitle} intro={now ? c.doneNow : fill(c.doneBody, { date })} />
      </div>
      {failed && <ActionFailed />}
      {!now && (
        <Rows
          rows={[
            { label: t.overview.accessEnds, value: date },
            { label: t.overview.nextPayment, value: c.none },
          ]}
        />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Link to={home} className={buttonClasses()}>
          {t.review.goToPlan}
        </Link>
        {!now && (
          <Button variant="secondary" loading={busy} onClick={() => void resume()}>
            {t.overview.resume}
          </Button>
        )}
      </div>
    </section>
  );
}
