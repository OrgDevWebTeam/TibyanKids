import { AlertBanner, Button, buttonClasses, CircleAlertIcon, TextField } from "@tibyan/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router";
import { PageTitle } from "./page-title";
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon } from "./dashboard-icons";
import { FOCUS_RING } from "./frame-look";
import {
  EMPTY_REPORT,
  missingFields,
  REPORT_LIMITS,
  type ReportField,
  type ReportValues,
  type SendReport,
  type SentReport,
  toNewReport,
} from "@/shared/utils/report-form";
import { textDirection } from "@/shared/i18n/config";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CARD, RAISED } from "./settings-look";
import { ProblemTypeField, RequiredMark } from "./problem-type-field";

// The Report page of a parent (Figma "Parent Dashboard", section 9) and of a teacher, which has no
// design of its own and differs by its problem types and words: the form with its states (required fields, sending,
// not sent), "How reporting works" beside it, and the thanks card once it is sent. The line
// under the title in the frames is a mistake (the designer, 15/12), so it is not here. Cancel
// drops the report, nothing is kept, and goes to the dashboard, as Done does.

export type ReportWords<T extends string> = Omit<Dictionary["report"], "types"> & {
  types: Record<T, string>;
};

type ReportPageProps<T extends string> = {
  words: ReportWords<T>;
  /** The problem types to choose from, in order. */
  types: readonly T[];
  send: SendReport<T>;
  /** Where Cancel and Done lead, below the language. */
  home: string;
  descriptionMax: number;
  /** Shown under the type while it is chosen. */
  noteFor?: (type: T | "") => { title: string; body: string } | undefined;
};

/** The page where a problem is reported. */
export function ReportPage<T extends string>(props: ReportPageProps<T>) {
  const { words: t, home } = props;
  const [sent, setSent] = useState<SentReport>();

  return (
    <>
      <PageTitle title={t.title} />
      <h1 className="text-[1.75rem] leading-9 font-bold text-ink lg:text-[2rem] lg:leading-10 rtl:leading-11 lg:rtl:leading-12">
        {t.title}
      </h1>
      {sent ? (
        <SentCard t={t.sent} home={home} reference={sent.reference} />
      ) : (
        // Wider than the frame's 560px, as Mohammad asked (19/12): the form takes the page's width,
        // with the steps beside it, or under it on narrower screens.
        <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
          <ReportForm {...props} onSent={setSent} />
          <HowItWorks t={t.how} />
        </div>
      )}
    </>
  );
}

/** The report's fields. */
function ReportForm<T extends string>({
  words: t,
  types,
  send,
  home,
  descriptionMax,
  noteFor,
  onSent,
}: ReportPageProps<T> & { onSent: (report: SentReport) => void }) {
  const { dict, locale } = useI18n();
  const [values, setValues] = useState<ReportValues<T>>(EMPTY_REPORT);
  const [missing, setMissing] = useState<ReportField[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "failed">("idle");
  const form = useRef<HTMLFormElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const sending = state === "sending";
  const note = noteFor?.(values.type);
  // Typed text reads its own way; an empty field's placeholder reads the page's way.
  const dir = (text: string) => (text ? "auto" : textDirection(locale));

  // The fields were off while sending, so the focus was lost: it goes to "Try again".
  useEffect(() => {
    if (state === "failed") retry.current?.focus();
  }, [state]);

  const errorText = (field: ReportField) => (missing.includes(field) ? t.errors[field] : undefined);

  /** A changed field drops its message; the whole form is checked again on send. */
  function change<K extends ReportField>(field: K, value: ReportValues<T>[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setMissing((current) => current.filter((name) => name !== field));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const { type } = values;
    const found = missingFields(values);
    // Drawn at once, so the first field with a problem can take the focus.
    flushSync(() => {
      setMissing(found);
      setState("idle");
    });
    if (found.length > 0 || !type) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState("sending");
    const result = await send(session.token, toNewReport({ ...values, type }));
    if (result.ok) onSent(result.data);
    else setState("failed");
  }

  return (
    <form
      ref={form}
      noValidate
      aria-label={t.title}
      onSubmit={(event) => void submit(event)}
      className={`flex w-full min-w-0 flex-col gap-6 lg:p-8 xl:flex-1 ${CARD} ${RAISED}`}
    >
      {missing.length > 0 && (
        <AlertBanner tone="danger" title={t.missingTitle}>
          {t.missingBody}
        </AlertBanner>
      )}
      {state === "failed" && (
        <AlertBanner
          tone="danger"
          title={t.failedTitle}
          action={
            <button
              ref={retry}
              type="submit"
              className={`rounded-sm underline decoration-2 underline-offset-2 ${FOCUS_RING}`}
            >
              {dict.common.retry}
            </button>
          }
        >
          {t.failedBody}
        </AlertBanner>
      )}

      <div className="grid items-start gap-6 md:grid-cols-2">
        <ProblemTypeField
          types={types}
          label={t.type}
          placeholder={t.typePlaceholder}
          names={t.types}
          value={values.type}
          error={errorText("type")}
          disabled={sending}
          onChange={(type) => change("type", type)}
        />
        {values.type === "other" && (
          <TextField
            id="report-problem"
            dir={dir(values.problem)}
            label={t.problem}
            placeholder={t.problemPlaceholder}
            required
            maxLength={REPORT_LIMITS.problem}
            autoComplete="off"
            disabled={sending}
            error={errorText("problem")}
            value={values.problem}
            onChange={(event) => change("problem", event.target.value)}
          />
        )}
        <div className={values.type === "other" ? "md:col-span-2" : undefined}>
          <TextField
            id="report-subject"
            dir={dir(values.subject)}
            label={t.subject}
            placeholder={t.subjectPlaceholder}
            required
            maxLength={REPORT_LIMITS.subject}
            autoComplete="off"
            disabled={sending}
            error={errorText("subject")}
            value={values.subject}
            onChange={(event) => change("subject", event.target.value)}
          />
        </div>
      </div>
      {note && (
        <AlertBanner tone="warning" title={note.title}>
          {note.body}
        </AlertBanner>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="report-description" className="leading-6 font-bold text-ink">
          {t.description}
          <RequiredMark />
        </label>
        {/* Grows with the text, where the browser can. */}
        <textarea
          id="report-description"
          dir={dir(values.description)}
          required
          rows={8}
          maxLength={descriptionMax}
          placeholder={t.descriptionPlaceholder}
          disabled={sending}
          aria-invalid={errorText("description") ? true : undefined}
          aria-describedby={errorText("description") && "report-description-error"}
          value={values.description}
          onChange={(event) => change("description", event.target.value)}
          className="field-sizing-content min-h-56 resize-none rounded-control border-2 border-control bg-surface p-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:bg-surface-muted disabled:text-ink-disabled aria-[invalid=true]:border-danger"
        />
        {errorText("description") && (
          <p
            id="report-description-error"
            className="flex items-start gap-1.5 text-caption font-medium text-danger"
          >
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{errorText("description")}</span>
          </p>
        )}
      </div>

      <p className="text-caption font-medium text-ink-muted">{t.privacy}</p>

      <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-6">
        {sending ? (
          <Button variant="ghost" disabled>
            {t.cancel}
          </Button>
        ) : (
          <Link to={`/${locale}/${home}`} className={buttonClasses("ghost")}>
            {t.cancel}
          </Link>
        )}
        {/* The design keeps the button's own icon while sending, so no spinner. */}
        <Button type="submit" disabled={sending} aria-busy={sending || undefined}>
          <TriangleAlertIcon className="size-5 shrink-0" />
          {sending ? t.sending : t.send}
        </Button>
      </div>
    </form>
  );
}

/** What happens with a report. */
function HowItWorks({ t }: { t: Dictionary["report"]["how"] }) {
  return (
    <section
      aria-labelledby="report-how"
      className={`flex w-full shrink-0 flex-col gap-6 lg:p-8 xl:w-80 min-[87.5rem]:w-96 ${CARD} ${RAISED}`}
    >
      <h2
        id="report-how"
        className="flex items-center gap-2 text-xl leading-7 font-bold text-ink rtl:leading-8"
      >
        <InfoIcon className="size-5 shrink-0 text-info" />
        {t.title}
      </h2>
      <ol className="grid gap-6 md:max-xl:grid-cols-3">
        {t.steps.map((step, index) => (
          <li key={step.title} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-info-tint text-sm font-bold text-info"
            >
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="leading-6 font-bold text-ink">{step.title}</h3>
              <p className="text-caption font-medium text-ink-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="border-t border-line pt-6 text-caption font-medium text-ink-muted">
        {t.thanks}
      </p>
    </section>
  );
}

/** The report was sent. */
function SentCard({
  t,
  home,
  reference,
}: {
  t: Dictionary["report"]["sent"];
  home: string;
  reference?: string;
}) {
  const { locale } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  // The form is gone: the focus moves to the answer, which is read out.
  useEffect(() => title.current?.focus(), []);

  return (
    <section
      aria-labelledby="report-sent"
      className={`flex w-full max-w-[640px] flex-col items-center gap-3 self-center text-center lg:gap-4 lg:p-8 ${CARD} ${RAISED}`}
    >
      <span
        aria-hidden="true"
        className="grid size-18 place-items-center rounded-full bg-secondary text-primary"
      >
        <CircleCheckIcon className="size-12" />
      </span>
      <h2
        ref={title}
        id="report-sent"
        tabIndex={-1}
        className="text-2xl leading-8 font-bold text-ink outline-none rtl:leading-9"
      >
        {t.title}
      </h2>
      <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.body}</p>
      {reference && (
        <p className="flex min-h-14 items-center gap-2 rounded-full bg-surface-muted px-4 text-caption font-medium text-ink-muted">
          {t.reference}
          <bdi dir="ltr" className="text-base font-bold text-ink">
            {reference}
          </bdi>
        </p>
      )}
      <Link to={`/${locale}/${home}`} className={`${buttonClasses("primary")} max-lg:w-full`}>
        {t.done}
      </Link>
    </section>
  );
}
