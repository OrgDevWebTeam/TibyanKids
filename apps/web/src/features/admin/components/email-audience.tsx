import { AlertBanner, TextField } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  countNews,
  findPeople,
  type EmailKind,
  type Emails,
  type NewsDraft,
  type Person,
} from "@/features/admin/utils/emails";

// Who an email is for (docs/contracts/admin-emails.md): news or an offer to everyone, to the
// ones on some plans or to chosen people, or a message to chosen people. The API decides who really gets it.

const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
const WAIT_MS = 300;
const DOT = " · ";

/** Puts the values in the {slots} of a text. */
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);

/** One choice of a few, as buttons in a row. */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-2 leading-6 font-bold text-ink">{label}</p>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            className={`min-h-9 rounded-full border px-4 text-sm font-bold ${FOCUS} ${
              value === option.value
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface text-ink-muted hover:text-ink"
            }`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Who gets the news. */
export function EmailAudience({
  token,
  emails,
  draft,
  errors,
  onChange,
}: {
  token: string;
  emails: Emails;
  draft: NewsDraft;
  errors: { audience: string | undefined; coupon: string | undefined };
  onChange: (next: Partial<NewsDraft>) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.audience;
  const id = useId();
  const message = draft.kind === "message";
  return (
    <>
      <div className="space-y-2">
        <Choice
          label={t.kind}
          value={draft.kind}
          options={(["news", "offer", "message"] as const).map((value) => ({
            value,
            label: t.kinds[value],
          }))}
          onChange={(kind) => onChange({ kind })}
        />
        <p className="text-sm text-ink-muted">{t.kindHelp[draft.kind]}</p>
      </div>
      {!message && (
        <Choice
          label={t.to}
          value={draft.to}
          options={(["all", "plans", "people"] as const).map((value) => ({
            value,
            label: t.tos[value],
          }))}
          onChange={(to) => onChange({ to })}
        />
      )}
      {!message && draft.to === "plans" && (
        <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
          <legend className="mb-2 leading-6 font-bold text-ink">{t.plans}</legend>
          {emails.plans.map(({ key, name }) => (
            <label key={key} className="flex items-center gap-2 text-ink">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={draft.plans.includes(key)}
                onChange={(e) =>
                  onChange({
                    plans: e.target.checked
                      ? [...draft.plans, key]
                      : draft.plans.filter((plan) => plan !== key),
                  })
                }
              />
              <bdi>{name[locale]}</bdi>
            </label>
          ))}
        </fieldset>
      )}
      {(message || draft.to === "people") && (
        <PeoplePicker
          token={token}
          kind={draft.kind}
          max={emails.limits.people}
          people={draft.people}
          onChange={(people) => onChange({ people })}
        />
      )}
      {errors.audience && <p className="text-caption font-medium text-danger">{errors.audience}</p>}
      {draft.kind === "offer" && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-coupon`} className="leading-6 font-bold text-ink">
            {t.coupon}
          </label>
          <select
            id={`${id}-coupon`}
            value={draft.coupon}
            aria-invalid={errors.coupon ? true : undefined}
            aria-describedby={`${id}-coupon-help`}
            className={`min-h-12 w-full rounded-control border-2 border-control bg-surface px-4 font-medium text-ink lg:w-80 ${FOCUS}`}
            onChange={(e) => onChange({ coupon: e.target.value })}
          >
            <option value="">{t.pickCoupon}</option>
            {emails.coupons.map(({ code, percent }) => (
              <option key={code} value={code}>
                {fill(t.couponOption, {
                  code: `\u2068${code}\u2069`,
                  percent: formatNumber(locale, percent),
                })}
              </option>
            ))}
          </select>
          <p
            id={`${id}-coupon-help`}
            className={`text-caption ${errors.coupon ? "font-medium text-danger" : "text-ink-muted"}`}
          >
            {errors.coupon ?? (emails.coupons.length ? t.couponHelp : t.noCoupons)}
          </p>
        </div>
      )}
    </>
  );
}

/** Finds people by name and adds them. */
function PeoplePicker({
  token,
  kind,
  max,
  people,
  onChange,
}: {
  token: string;
  kind: EmailKind;
  max: number;
  people: Person[];
  onChange: (people: Person[]) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.audience;
  const id = useId();
  const [search, type] = useState("");
  const [found, show] = useState<{ search: string; people: Person[] | null }>();
  const text = search.trim();
  const ready = text.length >= 2;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    const timer = setTimeout(() => {
      void findPeople(token, text).then((result) => {
        if (live) show({ search: text, people: result.ok ? result.data.people : null });
      });
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [token, text, ready]);

  const answer = ready && found?.search === text ? found.people : undefined;
  // They can still be chosen: the API leaves out whoever cannot get it
  const noteOf = ({ productNews, offers, role }: Person) => {
    if (kind === "news") return productNews ? undefined : t.newsOff;
    if (kind !== "offer" || offers) return undefined;
    return role === "parent" ? t.offersOff : t.notParent;
  };
  const line = (person: Person) => (
    <div className="min-w-0 grow">
      <p className="font-bold [overflow-wrap:anywhere] text-ink">
        <bdi>{person.name ?? person.email}</bdi>
      </p>
      <p className="text-sm [overflow-wrap:anywhere] text-ink-muted">
        <bdi dir="ltr">{person.email}</bdi>
        {person.plan && (
          <>
            {DOT}
            <bdi>{person.plan[locale]}</bdi>
          </>
        )}
      </p>
      {noteOf(person) && <p className="text-sm font-bold text-warning">{noteOf(person)}</p>}
    </div>
  );
  const link = `min-h-9 rounded-lg px-2 text-sm font-bold text-primary hover:bg-secondary disabled:opacity-50 ${FOCUS}`;

  return (
    <div className="space-y-3 rounded-control border border-line p-4">
      <TextField
        id={`${id}-search`}
        type="search"
        label={t.search}
        hint={t.searchHelp}
        autoComplete="off"
        value={search}
        onChange={(e) => type(e.target.value)}
        // Enter would send the form
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
      />
      <div role="status">
        {answer === null && <AlertBanner tone="danger">{t.searchFailed}</AlertBanner>}
        {answer?.length === 0 && <p className="text-sm text-ink-muted">{t.nobody}</p>}
      </div>
      {!!answer?.length && (
        <ul aria-label={t.results} className="divide-y divide-line">
          {answer.map((person) => {
            const chosen = people.some((one) => one.id === person.id);
            return (
              <li key={person.id} className="flex items-center gap-3 py-2">
                {line(person)}
                <button
                  type="button"
                  className={link}
                  aria-label={fill(t.addPerson, { email: person.email })}
                  disabled={chosen || people.length >= max}
                  onClick={() => onChange([...people, person])}
                >
                  {chosen ? t.added : t.add}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {people.length > 0 && (
        <>
          <p id={`${id}-chosen`} className="font-bold text-ink">
            {plural(locale, people.length, t.chosen)}
          </p>
          <ul aria-labelledby={`${id}-chosen`} className="divide-y divide-line">
            {people.map((person) => (
              <li key={person.id} className="flex items-center gap-3 py-2">
                {line(person)}
                <button
                  type="button"
                  className={link}
                  aria-label={fill(t.removePerson, { email: person.email })}
                  onClick={() => onChange(people.filter(({ id: one }) => one !== person.id))}
                >
                  {t.remove}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

type Target = Parameters<typeof countNews>[1];
/** How many would get it now: undefined while it is being counted, null when that did not work. */
export function useReach(token: string, target: Target | null): number | null | undefined {
  const key = target && JSON.stringify(target);
  const [counted, count] = useState<{ key: string; total: number | null }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    void countNews(token, JSON.parse(key) as Target).then((result) => {
      if (live) count({ key, total: result.ok ? result.data.total : null });
    });
    return () => {
      live = false;
    };
  }, [token, key]);
  if (!key) return 0;
  return counted?.key === key ? counted.total : undefined;
}
