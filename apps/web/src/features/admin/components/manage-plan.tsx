import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Button, Dialog, Skeleton } from "@tibyan/ui";
import { field } from "./customer-actions";
import { getPlanSettings } from "@/features/admin/utils/plan-settings";
import {
  getParentPlan,
  previewParentPlan,
  type ParentPlan,
  type PlanPreview,
} from "@/features/admin/utils/parent-plan-api";
import { type PlanSettings } from "@/features/admin/utils/plan-types";
import { ReauthDialog } from "./reauth-dialog";
import { formatAmount, type AccountRow } from "@/features/admin/utils/subscriptions";
import { fill } from "@/shared/utils/auth-rules";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { hasPicked, longDay, picksOf } from "@/shared/utils/plans";
import {
  MINUTES_STEP,
  PLANETS,
  type Cycle,
  type Picked,
  type Plan,
  type PlanChoice,
  type PlanKey,
} from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";

// Changing or cancelling one parent's plan. Nothing is charged or given back here: before the
// password the admin reads until when the plan is open, and what the parent pays then.

const MAX_MONTHS = 24;
const dot = " · ";

type Ready =
  | { kind: "plan"; body: { plan: PlanChoice; months: number; seen: string }; preview: PlanPreview }
  | { kind: "cancel"; when: "now" | "period_end"; seen: string };

export function ManagePlan({
  row,
  token,
  close,
  finish,
}: {
  row: AccountRow;
  token: string;
  close: () => void;
  /** After a change: the list has to be read again. */
  finish: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.subscriptions.manage;
  const { customers } = dict.admin;
  const words = dict.subscription;
  const [now, load] = useState<{ parent: ParentPlan; settings: PlanSettings } | null>();
  const [ready, confirm] = useState<Ready>();
  const name = row.name ?? row.id;
  const planName = (key: PlanKey) => {
    const { plans, custom } = now?.settings.values ?? {};
    const offer = key === "custom" ? custom : plans?.find((plan) => plan.key === key);
    // A deleted plan is only in what the parent has
    const own = now?.parent.plan?.key === key ? now.parent.plan.name : undefined;
    return (offer?.name ?? own)?.[locale] ?? key;
  };
  const day = (iso: string) => longDay(locale, iso);

  useEffect(() => {
    let live = true;
    void Promise.all([getParentPlan(token, row.id), getPlanSettings(token)]).then(
      ([parent, settings]) => {
        if (live)
          load(parent.ok && settings.ok ? { parent: parent.data, settings: settings.data } : null);
      },
    );
    return () => {
      live = false;
    };
  }, [row.id, token]);

  if (ready) {
    const path = "/subscriptions/" + row.id;
    const { operation, title, result } =
      ready.kind === "plan"
        ? {
            operation: { path: path + "/plan", values: ready.body },
            title: fill(t.changeTo, {
              plan: [planName(ready.body.plan.key), words.cycles[ready.body.plan.cycle]].join(dot),
            }),
            result:
              ready.preview.nextPaymentAt && ready.preview.nextPaymentCents !== null
                ? fill(t.thenPays, {
                    date: day(ready.preview.nextPaymentAt),
                    amount: formatAmount(locale, ready.preview.nextPaymentCents, "USD"),
                  })
                : fill(t.thenEnds, { date: day(ready.preview.periodEnd) }),
          }
        : {
            operation: {
              path: path + "/cancel",
              values: { when: ready.when, seen: ready.seen },
            },
            title: ready.when === "now" ? t.cancelNow : t.cancelLater,
            result: ready.when === "now" ? t.cancelNowHelp : t.cancelLaterHelp,
          };
    return (
      <ReauthDialog
        token={token}
        operations={[operation]}
        title={title}
        summary={<bdi>{name}</bdi>}
        risk={result}
        riskTitle={ready.kind === "plan" ? t.noCharge : t.noRefund}
        conflict={t.conflict}
        success={t.saved}
        close={close}
        finish={finish}
      />
    );
  }

  return (
    <Dialog open title={t.title} closeLabel={customers.cancel} onClose={close}>
      {now === undefined ? (
        <Skeleton className="h-64 w-full" />
      ) : now === null ? (
        <AlertBanner tone="danger">{t.loadError}</AlertBanner>
      ) : (
        <ManageForm
          {...now}
          id={row.id}
          name={name}
          token={token}
          planName={planName}
          close={close}
          confirm={confirm}
        />
      )}
    </Dialog>
  );
}

function ManageForm({
  parent,
  settings,
  id,
  name,
  token,
  planName,
  close,
  confirm,
}: {
  parent: ParentPlan;
  settings: PlanSettings;
  id: string;
  name: string;
  token: string;
  planName: (key: PlanKey) => string;
  close: () => void;
  confirm: (ready: Ready) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.subscriptions.manage;
  const words = dict.subscription;
  const { limits } = settings;
  const { plan: current, seen } = parent;
  const [action, act] = useState<"plan" | "period_end" | "now">("plan");
  const sold = settings.values.plans.flatMap((plan) => plan.key ?? []);
  // Theirs too when it was deleted: they can keep it for longer
  const keys = [...new Set([...sold, "custom", ...(current ? [current.key] : [])])];
  const [key, setKey] = useState<PlanKey>(current?.key ?? keys[0]!);
  const [cycle, setCycle] = useState<Cycle>(current?.cycle ?? "monthly");
  const [months, setMonths] = useState(parent.openTime ? "0" : "1");
  const mine = current?.key === "custom" ? current : undefined;
  const [children, setChildren] = useState(String(mine?.children ?? 1));
  const [picked, pick] = useState<Picked>(() => picksOf(mine as Plan | undefined));
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const custom = key === "custom";
  const cycles: Cycle[] = custom ? ["monthly", "six_months", "yearly"] : ["monthly", "yearly"];
  const canEndLater = parent.canCancel && parent.openTime && parent.state !== "cancelled";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (action !== "plan") return confirm({ kind: "cancel", when: action, seen });
    if (custom && !hasPicked(picked)) return fail(words.custom.pickTrack);
    const plan: PlanChoice = {
      key,
      cycle,
      ...(custom ? { children: Number(children), ...picked } : {}),
    };
    const body = { plan, months: Number(months), seen };
    wait(true);
    fail("");
    const result = await previewParentPlan(token, id, body);
    wait(false);
    if (result.ok) confirm({ kind: "plan", body, preview: result.data });
    else fail(result.error.kind === "conflict" ? t.conflict : t.previewError);
  }

  const number = (
    label: string,
    value: string,
    set: (value: string) => void,
    [min, max]: [number, number],
    help?: string,
    step = 1,
  ) => (
    <label key={label}>
      {label}
      <input
        className={field}
        type="number"
        inputMode="numeric"
        required
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {help && <span className="mt-1 block text-xs font-medium text-ink-muted">{help}</span>}
    </label>
  );

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-4 text-sm font-bold text-ink">
      <p className="rounded-control bg-background p-3 [overflow-wrap:anywhere]">
        <bdi className="block">{name}</bdi>
        <span className="font-medium text-ink-muted">
          {current
            ? [
                planName(current.key),
                words.cycles[current.cycle],
                parent.state &&
                  parent.state !== "active" &&
                  dict.admin.subscriptions.states[parent.state],
                parent.periodEnd && fill(t.openUntil, { date: longDay(locale, parent.periodEnd) }),
              ]
                .filter(Boolean)
                .join(dot)
            : t.noPlan}
        </span>
      </p>
      {parent.canCancel && (
        <fieldset className="grid gap-1">
          <legend className="mb-1">{t.action}</legend>
          {(["plan", ...(canEndLater ? (["period_end"] as const) : []), "now"] as const).map(
            (item) => (
              <label key={item} className="flex min-h-9 items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="action"
                  className={"size-4 accent-primary " + FOCUS_RING}
                  checked={action === item}
                  onChange={() => act(item)}
                />
                {item === "plan" ? t.change : item === "now" ? t.cancelNow : t.cancelLater}
              </label>
            ),
          )}
        </fieldset>
      )}
      {action === "plan" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              {t.plan}
              <select
                className={field}
                value={key}
                onChange={(e) => {
                  const next = e.target.value as PlanKey;
                  setKey(next);
                  if (next !== "custom" && cycle === "six_months") setCycle("monthly");
                }}
              >
                {keys.map((item) => (
                  <option key={item} value={item}>
                    {planName(item)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.cycle}
              <select
                className={field}
                value={cycle}
                onChange={(e) => setCycle(e.target.value as Cycle)}
              >
                {cycles.map((item) => (
                  <option key={item} value={item}>
                    {words.cycles[item]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {custom && (
            <>
              <fieldset>
                <legend>{t.planetMinutes}</legend>
                <p className="mb-2 text-xs font-medium text-ink-muted">{t.planetMinutesHelp}</p>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {PLANETS.map((planet) =>
                    number(
                      words.custom.planets[planet],
                      String(picked.planets[planet] ?? 0),
                      (text) => {
                        const planets = { ...picked.planets, [planet]: Number(text) };
                        // 0: the planet is not in the plan
                        if (!planets[planet]) delete planets[planet];
                        pick({ ...picked, planets });
                      },
                      [0, limits.customMinutes[1]],
                      undefined,
                      MINUTES_STEP,
                    ),
                  )}
                </div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-3">
                {number(words.custom.childrenLabel, children, setChildren, limits.children)}
                {number(
                  words.custom.oneToOneLabel,
                  String(picked.oneToOne),
                  (text) => pick({ ...picked, oneToOne: Number(text) }),
                  limits.oneToOne,
                )}
                {number(
                  words.custom.groupLabel,
                  String(picked.groupSessions),
                  (text) => pick({ ...picked, groupSessions: Number(text) }),
                  limits.groupSessions,
                )}
              </div>
              <div className="flex flex-wrap gap-x-5">
                {(["teacherReview", "levelUp"] as const).map((name) => (
                  <label key={name} className="flex min-h-9 items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      className={"size-4 accent-primary " + FOCUS_RING}
                      checked={picked[name]}
                      onChange={(e) => pick({ ...picked, [name]: e.target.checked })}
                    />
                    {words.custom[name]}
                  </label>
                ))}
              </div>
            </>
          )}
          {number(
            t.months,
            months,
            setMonths,
            [parent.openTime ? 0 : 1, MAX_MONTHS],
            parent.openTime ? t.monthsHelp : t.monthsNeeded,
          )}
          <p className="font-medium text-ink-muted">{t.noCharge}</p>
        </>
      ) : (
        <p className="font-medium text-ink-muted">
          {action === "now" ? t.cancelNowHelp : t.cancelLaterHelp} {t.noRefund}
        </p>
      )}
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="flex flex-wrap justify-end gap-4">
        <button type="button" onClick={close} className={FOCUS_RING}>
          {dict.admin.customers.cancel}
        </button>
        <Button type="submit" loading={busy}>
          {dict.admin.reauth.next}
        </Button>
      </div>
    </form>
  );
}
