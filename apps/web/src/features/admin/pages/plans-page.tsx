import {
  type RefObject,
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useBlocker } from "react-router";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { changesOf, getPlanSettings, isChanged } from "@/features/admin/utils/plan-settings";
import {
  NO_EDITS,
  emptyPlan,
  isMoney,
  rangeOf,
  readDraft,
  withEdits,
  type DraftCustom,
  type DraftPlan,
  type Edits,
} from "@/features/admin/utils/plan-draft";
import {
  type PLANETS,
  type PLANET_RATES,
  type PlanOfferValues,
  type PlanSettings,
  type PlanValues,
  type Rate,
} from "@/features/admin/utils/plan-types";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { formatAmount } from "@/features/admin/utils/subscriptions";
import { AwardIcon, ChevronBackIcon, PlusIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatMoney } from "@/shared/utils/money";
import { customFrom, isRecommended } from "@/shared/utils/plans";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession, useSession } from "@/shared/session/session-store";
import {
  CustomCard,
  FREE_ICON,
  PLAN_ICONS,
} from "@/features/parent/components/subscription/plan-card";
import { PlanChanges } from "@/features/admin/components/plan-changes";
import { Amount, type Editing, type Language } from "@/features/admin/components/plan-fields";
import { EditOrPreview, PlanCards } from "@/features/admin/components/plans-preview";
import { CustomPlan, Discounts } from "@/features/admin/components/custom-plan-section";
import { UnsavedPlans } from "@/features/admin/components/unsaved-plans";

// What the plans cost and give (docs/contracts/admin-plans.md). The cards parents see are changed
// where they stand. One bar saves or undoes everything that was changed, with one password.

/** The plans, for admins only. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.admin.plans;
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
      <Plans key={session.account.userId} token={session.token} />
    </>
  );
}

/** The plans, the custom plan and the discounts, saved together. */
function Plans({ token }: { token: string }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.plans;
  const words = dict.subscription;
  const [saved, load] = useState<PlanSettings | null>();
  const [revision, refresh] = useState(0);
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const [tried, setTried] = useState(false);
  const [language, setLanguage] = useState<Language>(locale);
  const [preview, setPreview] = useState(false);
  const [asking, ask] = useState<PlanValues>();
  const [undoing, undo] = useState(false);
  const [done, finish] = useState(false);
  // The changes were saved: what was typed goes when the saved values are here
  const stored = useRef(false);
  const page = useRef<HTMLDivElement>(null);
  useSavedPlans({ token, stored, setEdits, load, revision });

  const read = saved && readDraft(withEdits(saved.values, edits), saved.limits);
  const broken = !!read && Object.keys(read.wrong).length > 0;
  const dirty = !!saved && !!read && (broken || isChanged(changesOf(saved.values, read.values)));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname !== nextLocation.pathname &&
      getSession().status === "signed-in",
  );

  if (!saved || !read)
    return saved === null ? (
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

  const { limits, kinds } = saved;
  const now = withEdits(saved.values, edits);
  const say = (name: string, value: number) =>
    isMoney(name) ? formatAmount(locale, value, "USD") : formatNumber(locale, value);
  const change = (next: Partial<Edits>) => {
    setEdits({ ...edits, ...next });
    finish(false);
  };
  const setPlan = (plan: DraftPlan, next: Partial<DraftPlan>) =>
    change({ plans: { ...edits.plans, [plan.id]: { ...plan, ...next } } });
  const setCustom = (next: Partial<DraftCustom>) => change({ custom: { ...now.custom, ...next } });

  const editing: Editing = { language, limits, kinds, wrong: read.wrong, tried };
  const problem = !tried ? undefined : broken ? t.fix : read.noneSold ? t.noneSold : undefined;
  const clear = () => {
    setEdits(NO_EDITS);
    setTried(false);
    undo(false);
  };
  function save(values: PlanValues) {
    if (!broken && !read?.noneSold) return ask(values);
    setTried(true);
    setPreview(false);
    // Only words of the other language are missing: show where they go
    const missing = Object.entries(read?.wrong ?? {});
    const other = language === "en" ? "ar" : "en";
    if (
      missing.length &&
      missing.every(([field, wrong]) => wrong === "text" && field.endsWith("." + other))
    )
      setLanguage(other);
    requestAnimationFrame(() =>
      page.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
    );
  }
  const rateName = (name: Rate) => {
    const [planet, rate] = name.split(".") as [(typeof PLANETS)[number], string | undefined];
    const { rates } = t;
    return rate === undefined
      ? rates[name as keyof typeof rates]
      : `${words.custom.planets[planet]}: ${rates[rate as (typeof PLANET_RATES)[number]]}`;
  };

  const plans = [now.free, ...now.plans].map((plan) => {
    const free = plan === now.free;
    const name = plan.name[locale].trim() || plan.name[language].trim() || t.newPlan;
    const { values } = read;
    const offer: Omit<PlanOfferValues, "key"> = free
      ? { ...values.free, monthlyCents: 0, discount: 0 }
      : values.plans[now.plans.indexOf(plan)]!;
    const recommended = !free && plan.key !== null && isRecommended({ ...offer, key: plan.key });
    const look = {
      Icon: free ? FREE_ICON : (PLAN_ICONS[plan.key ?? ""] ?? AwardIcon),
      recommended,
      marked: recommended && !offer.hidden,
      ...(offer.hidden ? { tag: t.hiddenTag } : {}),
    };
    return { plan, free, name, offer, look };
  });
  const remove = ({ id, key }: DraftPlan) => {
    const others = Object.fromEntries(Object.entries(edits.plans).filter(([plan]) => plan !== id));
    change({ plans: others, deleted: key ? [...edits.deleted, id] : edits.deleted });
  };
  const segment = (label: string, on: boolean, choose: () => void, icon?: ReactNode) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-sm font-bold ${FOCUS_RING} ${
        on ? "bg-surface text-link shadow-sm" : "text-ink-muted hover:text-ink"
      }`}
      onClick={choose}
    >
      {icon}
      {label}
    </button>
  );
  const labelled = (label: string, field: ReactNode) => (
    <div key={label} className="space-y-2">
      <p className="text-sm leading-5 font-medium text-ink">{label}</p>
      {field}
    </div>
  );
  /** A price or a maximum of the custom plan. */
  const rate = (name: Rate, label = rateName(name)) =>
    labelled(
      label,
      <Amount
        field={name}
        name={name}
        label={rateName(name)}
        value={now.custom.rates[name]}
        range={rangeOf(name, limits)}
        step={name === "maxMinutes" ? 5 : 1}
        editing={editing}
        onChange={(value) => setCustom({ rates: { ...now.custom.rates, [name]: value ?? "" } })}
      />,
    );
  const group = (title: string, children: ReactNode) => (
    <div className="space-y-3 border-t border-line pt-4">
      <h3 className="text-base font-extrabold text-ink">{title}</h3>
      {children}
    </div>
  );
  const columns = "grid gap-x-6 gap-y-5 @2xl:grid-cols-2 @5xl:grid-cols-4";

  return (
    <div
      ref={page}
      // The bar at the bottom never lies over the field that is typed in
      className="@container space-y-6 [&_input]:scroll-mb-32 [&_textarea]:scroll-mb-32"
    >
      <div role="status" className="empty:hidden">
        {done && <AlertBanner tone="success">{t.saved}</AlertBanner>}
      </div>
      <EditOrPreview
        segment={segment}
        preview={preview}
        setPreview={setPreview}
        language={language}
        setLanguage={setLanguage}
      />
      <PlanCards
        plans={plans}
        preview={preview}
        kinds={kinds}
        editing={editing}
        setPlan={setPlan}
        remove={remove}
      />
      {!preview && (
        <Button
          type="button"
          variant="secondary"
          disabled={now.plans.length >= limits.plans[1]}
          onClick={() => {
            const fresh = emptyPlan();
            change({ plans: { ...edits.plans, [fresh.id]: fresh } });
            requestAnimationFrame(() => document.getElementById(`${fresh.id}.name.words`)?.focus());
          }}
        >
          <PlusIcon className="size-5" />
          {t.addPlan}
        </Button>
      )}
      {preview ? (
        <CustomCard
          title={words.plans.customTitle}
          {...(now.custom.hidden ? { tag: t.hiddenTag } : {})}
          from
          price={formatMoney(locale, customFrom(read.values.custom), false)}
          per={words.per.monthly}
        />
      ) : (
        <>
          <CustomPlan
            now={now}
            limits={limits}
            editing={editing}
            setCustom={setCustom}
            group={group}
            rate={rate}
            columns={columns}
          />
          <Discounts
            labelled={labelled}
            now={now}
            limits={limits}
            editing={editing}
            change={change}
          />
          <p className="rounded-control bg-info-tint p-3 text-sm font-medium text-info">
            {t.intro}
          </p>
        </>
      )}
      {dirty && <UnsavedPlans problem={problem} undo={undo} save={save} read={read} />}
      {asking && (
        <Confirm
          token={token}
          saved={saved}
          values={asking}
          say={say}
          rateName={rateName}
          close={() => {
            ask(undefined);
            // A refused change can mean that somebody else saved first
            refresh((v) => v + 1);
          }}
          finish={() => {
            stored.current = true;
            setTried(false);
            ask(undefined);
            finish(true);
            refresh((v) => v + 1);
          }}
        />
      )}
      <Dialog
        open={undoing}
        title={t.undoTitle}
        closeLabel={t.stay}
        onClose={() => undo(false)}
        actions={
          <>
            <Button variant="ghost" onClick={clear}>
              {t.undo}
            </Button>
            <Button onClick={() => undo(false)}>{t.stay}</Button>
          </>
        }
      >
        {t.leaveHelp}
      </Dialog>
      <Dialog
        open={blocker.state === "blocked"}
        title={t.leaveTitle}
        closeLabel={t.stay}
        onClose={() => blocker.state === "blocked" && blocker.reset()}
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => blocker.state === "blocked" && blocker.proceed()}
            >
              {t.leave}
            </Button>
            <Button onClick={() => blocker.state === "blocked" && blocker.reset()}>{t.stay}</Button>
          </>
        }
      >
        {t.leaveHelp}
      </Dialog>
    </div>
  );
}

type UseSavedPlansProps = {
  token: string;
  stored: RefObject<boolean>;
  setEdits: Dispatch<SetStateAction<Edits>>;
  load: Dispatch<SetStateAction<PlanSettings | null | undefined>>;
  revision: number;
};

/** Reads the saved plans, again after each change. */
function useSavedPlans({ token, stored, setEdits, load, revision }: UseSavedPlansProps) {
  useEffect(() => {
    let live = true;
    void getPlanSettings(token).then((result) => {
      if (!live) return;
      if (stored.current) setEdits(NO_EDITS);
      stored.current = false;
      load(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [token, revision, stored, setEdits, load]);
}

type ConfirmProps = {
  token: string;
  saved: PlanSettings;
  values: PlanValues;
  say: (name: string, value: number) => string;
  rateName: (name: Rate) => string;
  close: () => void;
  finish: () => void;
};

/** Every change in words, then the password. */
function Confirm({ token, saved, values, close, finish, ...names }: ConfirmProps) {
  const t = useI18n().dict.admin.plans;
  const changes = changesOf(saved.values, values);
  return (
    <ReauthDialog
      token={token}
      operations={[{ path: "/plans", values: { version: saved.version, values } }]}
      title={t.save}
      summary={<PlanChanges before={saved.values} after={values} changes={changes} {...names} />}
      risk={t.risk + (changes.deleted.length ? " " + t.deleteRisk : "")}
      conflict={t.conflict}
      success={t.saved}
      close={close}
      finish={finish}
    />
  );
}
