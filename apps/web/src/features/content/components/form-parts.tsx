import { AlertBanner } from "@tibyan/ui";
import {
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useContext,
  useId,
  useState,
} from "react";
import { type Locale } from "@/shared/i18n/config";
import {
  AGE_BANDS,
  LEVELS,
  type AgeBand,
  type Level,
  ageLabel,
} from "@/features/content/utils/content-list";
import { formatDate } from "@/shared/i18n/format";
import { ELEVATION_3, filterFieldClasses } from "@/shared/components/filter-select";
import { DayButton } from "@/shared/components/month-days";
import { monthTitle } from "@/shared/utils/session-format";
import {
  CalendarIcon,
  CircleAlertIcon,
  CloseIcon,
  GlobeIcon,
} from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChevronBackIcon, ChevronDownIcon } from "@/shared/components/session-icons";
import {
  type CalendarDay,
  addDays,
  dayAsDate,
  daysBetween,
  firstOfMonth,
  monthWeeks,
  nextMonth,
  sameDay,
} from "@/shared/utils/weekly-time";

// The fields of Ola's Add content forms: a list with a placeholder, a switch, the day field with its
// calendar, and the languages of a form. Each has its label, hint and error, linked for screen readers.

/** A hint under a field, or its error in its place (Caption, danger, with the alert icon). */
export function FieldNote({
  id,
  hint,
  error,
  dir,
  icon = true,
}: {
  id: string;
  hint?: string;
  error?: string;
  dir?: "rtl" | "ltr";
  /** The design draws the list's error (Planet) without the icon. */
  icon?: boolean;
}) {
  if (error) {
    return (
      <p
        id={`${id}-error`}
        dir={dir}
        className="flex items-start gap-1.5 text-[13px] leading-5 font-medium text-danger"
      >
        {icon && <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />}
        <span>{error}</span>
      </p>
    );
  }
  if (!hint) return null;
  return (
    <p id={`${id}-hint`} dir={dir} className="text-[13px] leading-5 font-medium text-ink-muted">
      {hint}
    </p>
  );
}

export const noteOf = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

/** A list with a placeholder (Forms/Select): 64px, and red when it has an error. */
export function FormSelect<Value extends string>({
  label,
  placeholder,
  options,
  value,
  onChange,
  hint,
  error,
  disabled = false,
}: {
  label: string;
  placeholder?: string;
  /** The type list once the content is saved: its type cannot change. */
  disabled?: boolean;
  options: { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = options.findIndex((option) => option.value === value);
  const last = options.length - 1;

  function show() {
    setActive(Math.max(chosen, 0));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].includes(key)) return;
    event.preventDefault();
    if (key === "ArrowDown") setActive(Math.min(active + 1, last));
    else if (key === "ArrowUp") setActive(Math.max(active - 1, 0));
    else if (key === "Home") setActive(0);
    else if (key === "End") setActive(last);
    else if (key === "Escape") setOpen(false);
    else choose(active);
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-2">
      <span id={`${id}-label`} className="leading-6 font-bold text-ink">
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-describedby={noteOf(id, error, hint)}
        aria-invalid={error ? true : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={`${filterFieldClasses(open)} bg-surface ${error && !open ? "border-danger!" : ""}`}
      >
        <bdi className="min-w-0 flex-1 truncate">{options[chosen]?.label ?? placeholder}</bdi>
        <ChevronDownIcon
          className={`size-5 shrink-0 text-ink-muted motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-labelledby={`${id}-label`}
        className={`absolute inset-x-0 top-[5.5rem] z-20 max-h-80 flex-col gap-1 overflow-y-auto rounded-2xl bg-secondary p-2 ${ELEVATION_3} ${open ? "flex" : "hidden"}`}
      >
        {options.map((option, index) => (
          // The focus stays on the field, whose keys work the list.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <li
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === chosen}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
            className={`flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg px-3 py-1 leading-6 font-medium text-ink ${
              index === active ? "bg-surface/60" : ""
            }`}
          >
            <bdi className="min-w-0 flex-1">{option.label}</bdi>
          </li>
        ))}
      </ul>
      <FieldNote id={id} hint={hint} error={error} icon={false} />
    </div>
  );
}

/** A switch (Forms/Toggle): 48 by 28, primary when on. */
export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <label htmlFor={id} className="leading-6 font-bold text-ink">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
          checked ? "bg-primary" : "bg-control"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 size-5 rounded-full bg-surface motion-safe:transition-[inset-inline-start] ${
            checked ? "start-6" : "start-1"
          }`}
        />
      </button>
    </div>
  );
}

export const toDay = (value: string): CalendarDay => {
  const [year, month, day] = value.split("-").map(Number);
  return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 };
};
const toValue = ({ year, month, day }: CalendarDay) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** "Monday, 22 Dec 2025" and "الإثنين، 22 ديسمبر 2025", as the design writes the day. */
export function fieldDay(locale: Locale, value: string) {
  const date = dayAsDate(toDay(value));
  const part = (options: Intl.DateTimeFormatOptions) =>
    formatDate(locale, date, { timeZone: "UTC", ...options });
  const comma = locale === "ar" ? "، " : ", ";
  return `${part({ weekday: "long" })}${comma}${part({ day: "numeric" })} ${part({ month: locale === "ar" ? "long" : "short" })} ${part({ year: "numeric" })}`;
}

const A_SUNDAY: CalendarDay = { year: 2026, month: 11, day: 1 };

type MonthLabels = { previousMonth: string; nextMonth: string };

/**
 * A month (Sunday first). Days before today cannot be chosen; today has a ring and each chosen day
 * is filled, as in the design's calendar.
 */
function MonthCalendar({
  locale,
  today,
  chosen,
  onDay,
  labels,
}: {
  locale: Locale;
  today: CalendarDay;
  chosen: readonly string[];
  onDay: (value: string) => void;
  labels: MonthLabels;
}) {
  const [month, setMonth] = useState(() => {
    const next = chosen.map(toDay).find((day) => daysBetween(today, day) >= 0);
    return firstOfMonth(next ?? today);
  });
  const narrow = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  const arrow =
    "grid size-11 place-items-center rounded-full text-primary hover:bg-secondary disabled:text-ink-disabled focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
  return (
    <>
      <div className="flex items-center">
        <button
          type="button"
          aria-label={labels.previousMonth}
          disabled={daysBetween(firstOfMonth(today), month) <= 0}
          onClick={() => setMonth(nextMonth(month, -1))}
          className={arrow}
        >
          <ChevronBackIcon className="size-5" />
        </button>
        <p aria-live="polite" className="flex-1 text-center leading-6 font-bold text-ink">
          {monthTitle(locale, month)}
        </p>
        <button
          type="button"
          aria-label={labels.nextMonth}
          onClick={() => setMonth(nextMonth(month, 1))}
          className={arrow}
        >
          <ChevronBackIcon className="size-5 -scale-x-100 rtl:scale-x-100" />
        </button>
      </div>
      <table className="w-full table-fixed border-separate border-spacing-y-1">
        <thead>
          <tr>
            {Array.from({ length: 7 }, (_, index) => {
              const weekday = dayAsDate(addDays(A_SUNDAY, index));
              return (
                <th key={index} scope="col" className="p-0">
                  <abbr
                    title={long.format(weekday)}
                    className="text-[13px] font-medium text-ink-muted no-underline"
                  >
                    {narrow.format(weekday)}
                  </abbr>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month, 0).map((week, index) => (
            <tr key={index}>
              {week.map((cell, place) => (
                <td key={place} className="p-0 text-center">
                  {cell && (
                    <DayButton
                      locale={locale}
                      cell={cell}
                      today={sameDay(cell, today)}
                      chosen={chosen.includes(toValue(cell))}
                      free={daysBetween(today, cell) >= 0}
                      onDay={(day) => onDay(toValue(day))}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** The day field: opens a month under it, and closes once a day is chosen. */
export function DateField({
  locale,
  label,
  value,
  today,
  onChange,
  hint,
  error,
  labels,
}: {
  locale: Locale;
  label: string;
  value: string | null;
  today: CalendarDay;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  labels: MonthLabels;
}): ReactNode {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative flex flex-col gap-2">
      <span id={`${id}-label`} className="leading-6 font-bold text-ink">
        {label}
      </span>
      <button
        type="button"
        aria-labelledby={`${id}-label`}
        aria-describedby={noteOf(id, error, hint)}
        aria-expanded={open}
        aria-controls={`${id}-calendar`}
        onClick={() => setOpen(!open)}
        className={`${filterFieldClasses(false)} ${open ? "border-primary! outline-3 outline-primary" : ""} ${error ? "border-danger!" : ""}`}
      >
        <CalendarIcon className="size-5 shrink-0 text-ink-muted" />
        <span className="min-w-0 flex-1 truncate">{value ? fieldDay(locale, value) : ""}</span>
      </button>
      <FieldNote id={id} hint={hint} error={error} />
      {open && (
        <div
          id={`${id}-calendar`}
          className={`z-20 flex w-[288px] flex-col gap-2 rounded-2xl border border-line bg-surface p-4 ${ELEVATION_3}`}
        >
          <MonthCalendar
            locale={locale}
            today={today}
            chosen={value ? [value] : []}
            onDay={(day) => {
              onChange(day);
              setOpen(false);
            }}
            labels={labels}
          />
        </div>
      )}
    </div>
  );
}

/**
 * One day or several: the month stays open, each press adds a day or takes it away, and the chosen
 * days are listed beside it, each with a button to take it away.
 */
export function DaysField({
  locale,
  label,
  values,
  most,
  today,
  onChange,
  hint,
  error,
  labels,
}: {
  locale: Locale;
  label: string;
  values: readonly string[];
  /** No more days can be added after this many. */
  most: number;
  today: CalendarDay;
  onChange: (values: string[]) => void;
  hint: string;
  error?: string;
  labels: MonthLabels & { noDays: string; removeDay: string };
}) {
  const id = useId();
  const remove = (day: string) => onChange(values.filter((other) => other !== day));
  function press(day: string) {
    if (values.includes(day)) remove(day);
    else if (values.length < most) onChange([...values, day].sort());
  }
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={noteOf(id, error, hint)}
      className="grid items-start gap-4 md:grid-cols-[288px_minmax(0,1fr)] md:gap-6"
    >
      <div
        className={`flex w-full max-w-[288px] flex-col gap-2 rounded-2xl border bg-surface p-4 ${error ? "border-danger" : "border-line"}`}
      >
        <MonthCalendar
          locale={locale}
          today={today}
          chosen={values}
          onDay={press}
          labels={labels}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <span id={`${id}-label`} className="leading-6 font-bold text-ink">
          {label}
        </span>
        <FieldNote id={id} hint={hint} error={error} />
        {values.length === 0 ? (
          <p className="mt-1 rounded-card border border-dashed border-control p-4 text-sm leading-6 font-medium text-ink-muted">
            {labels.noDays}
          </p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-2">
            {values.map((day) => (
              <li
                key={day}
                className="flex items-center rounded-full bg-secondary ps-4 text-sm leading-6 font-bold text-on-secondary"
              >
                {fieldDay(locale, day)}
                <button
                  type="button"
                  aria-label={labels.removeDay.replace("{day}", fieldDay(locale, day))}
                  onClick={() => remove(day)}
                  className="grid size-11 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <CloseIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Chips that can each be on or off (56px, primary when on), with one for all of them if asked. */
export function ToggleChips<Value extends string>({
  legend,
  options,
  chosen,
  onChange,
  all,
  hint,
  error,
  disabled = false,
}: {
  legend: string;
  options: readonly { value: Value; label: string }[];
  chosen: readonly Value[];
  onChange: (next: Value[]) => void;
  /** The first chip: every option at once, or none. */
  all?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const every = chosen.length === options.length;
  const chip = (on: boolean) =>
    `min-h-14 rounded-full border-2 px-5 leading-6 font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed ${
      on
        ? "border-primary bg-secondary text-on-secondary"
        : `bg-surface text-ink enabled:hover:border-control-hover disabled:text-ink-disabled ${error ? "border-danger" : "border-control"}`
    }`;
  return (
    <fieldset
      disabled={disabled}
      aria-describedby={noteOf(id, error, hint)}
      className="flex min-w-0 flex-col gap-2"
    >
      <legend className="mb-2 leading-6 font-bold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {all && (
          <button
            type="button"
            aria-pressed={every}
            onClick={() => onChange(every ? [] : options.map((option) => option.value))}
            className={chip(every)}
          >
            {all}
          </button>
        )}
        {options.map(({ value, label }) => {
          const on = chosen.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange(on ? chosen.filter((other) => other !== value) : [...chosen, value])
              }
              className={chip(on)}
            >
              {label}
            </button>
          );
        })}
      </div>
      <FieldNote id={id} hint={hint} error={error} />
    </fieldset>
  );
}

type ChipsProps<Value> = {
  chosen: readonly Value[];
  onChange: (next: Value[]) => void;
  hint?: string;
  error?: string;
  disabled?: boolean;
};

/** One, several or all of the age bands. */
export function AgeChips(props: ChipsProps<AgeBand>) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  return (
    <ToggleChips
      legend={t.age}
      all={t.who.all}
      options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
      {...props}
    />
  );
}

/** One, several or all of the levels. */
export function LevelChips(props: ChipsProps<Level>) {
  const { dict } = useI18n();
  const { who } = dict.contentAdmin.add;
  const { levels } = dict.contentAdmin.content;
  return (
    <ToggleChips
      legend={who.level}
      all={who.allLevels}
      options={LEVELS.map((value) => ({ value, label: levels[value] }))}
      {...props}
    />
  );
}

/**
 * Whether a form shows only the app's language (features/content/utils/one-language.ts). A form
 * with no provider shows both.
 */
export const OneLanguage = createContext(false);

/** The languages a form shows: the app's own, or both with English on the left in Arabic too. */
export function useSides(): { sides: readonly ("en" | "ar")[]; one: boolean } {
  const { locale } = useI18n();
  const one = useContext(OneLanguage);
  return { one, sides: one ? [locale] : locale === "ar" ? ["ar", "en"] : ["en", "ar"] };
}

/**
 * The same fields in each language that shows: alone across the card, or in two frames.
 * `error` says where to put a problem that the form names once: on the side that must be written.
 */
export function Sides({
  children,
}: {
  children: (lang: "en" | "ar", side: { error: boolean }) => ReactNode;
}) {
  const { dict } = useI18n();
  const { sides, one } = useSides();
  if (one) {
    const [lang = "en"] = sides;
    return <div className="flex min-w-0 flex-col gap-4">{children(lang, { error: true })}</div>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sides.map((lang) => (
        <LanguageFrame key={lang} lang={lang} labels={dict.contentAdmin.add.panels[lang]}>
          {children(lang, { error: lang === "en" })}
        </LanguageFrame>
      ))}
    </div>
  );
}

/** Under a form's head: the other language is written for the author, or why both must be. */
export function LanguageNote({ why }: { why: "off" | "half" | null }) {
  const t = useI18n().dict.contentAdmin.add.language;
  if (why) return <AlertBanner tone={why === "off" ? "warning" : "info"}>{t[why]}</AlertBanner>;
  return (
    <p className="flex items-start gap-2 text-sm leading-6 font-medium text-ink-muted">
      <GlobeIcon className="mt-0.5 size-5 shrink-0 text-primary" />
      {t.note}
    </p>
  );
}

/**
 * One language of a form (Aa English · ع العربية). Its labels are always in its own language,
 * whatever the app's language, as in the design; the Arabic one is written right to left.
 */
function LanguageFrame({
  lang,
  labels,
  children,
}: {
  lang: "en" | "ar";
  labels: { name: string; badge: string; required: string };
  children: ReactNode;
}) {
  return (
    <fieldset
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-4"
    >
      <legend className="sr-only">{labels.name}</legend>
      <div aria-hidden="true" className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-secondary leading-6 font-bold text-on-secondary">
          {labels.badge}
        </span>
        <span className="flex-1 leading-6 font-bold text-ink">{labels.name}</span>
        <span className="text-[13px] leading-5 font-medium text-ink-muted">{labels.required}</span>
      </div>
      {children}
    </fieldset>
  );
}

const RADIO_DOT =
  "grid size-6 shrink-0 place-items-center rounded-full border-2 border-control peer-checked:border-primary peer-checked:bg-primary";

/** A radio card (Ola's "Keep challenges" / "Leave challenges out"): icon, title, hint and dot. */
export function ChoiceCard({
  name,
  checked,
  onChange,
  icon,
  title,
  hint,
  disabled = false,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  icon: ReactNode;
  title: string;
  hint: string;
  /** Kept as it is, such as the category of a published lesson. */
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex min-h-18 items-center ${disabled ? "" : "cursor-pointer"} gap-3 rounded-card border-2 p-3.5 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
        checked
          ? "border-primary bg-secondary/60"
          : `border-line bg-surface ${disabled ? "" : "hover:border-control"}`
      }`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-lg text-primary ${checked ? "bg-surface" : "bg-secondary"}`}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="leading-6 font-bold text-ink">{title}</span>
        <span className="text-[13px] leading-5 font-medium text-ink-muted">{hint}</span>
      </span>
      <span aria-hidden="true" className={RADIO_DOT}>
        <span className={`size-2 rounded-full bg-surface ${checked ? "" : "hidden"}`} />
      </span>
    </label>
  );
}

/** Chips where one is chosen (Ola's "Where it happens"): 56px, primary when chosen. */
export function ChipChoice<Value extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  error,
}: {
  legend: string;
  name: string;
  options: { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 leading-6 font-bold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = option.value === value;
          return (
            <label
              key={option.value}
              className={`flex min-h-14 cursor-pointer items-center rounded-full border-2 px-4 leading-6 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
                on
                  ? "border-primary bg-secondary text-on-secondary"
                  : `bg-surface text-ink hover:border-control-hover ${error ? "border-danger" : "border-control"}`
              }`}
            >
              <input
                type="radio"
                name={name}
                checked={on}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      <FieldNote id={id} error={error} />
    </fieldset>
  );
}
