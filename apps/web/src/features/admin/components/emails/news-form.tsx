import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { EmailAudience, useReach } from "@/features/admin/components/email-audience";
import {
  emptyNews,
  readNews,
  sendTest,
  targetOf,
  type Emails,
  type NewsDraft,
} from "@/features/admin/utils/emails";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { fill } from "@/shared/utils/auth-rules";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { PANEL } from "./email-look";
import { NewsBody, NewsLink } from "./news-fields";

type Values = ReturnType<typeof readNews>["values"];

/** Writes news to the families: a test first, then to everyone. */
export function NewsForm({
  token,
  emails,
  onChanged,
  onSent,
}: {
  token: string;
  emails: Emails;
  /** The number of readers may be another one. */
  onChanged: () => void;
  onSent: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.emails.news;
  const { limits } = emails;
  const id = useId();
  const [draft, write] = useState<NewsDraft>(emptyNews);
  const [tried, setTried] = useState(false);
  const [test, setTest] = useState<"busy" | "sent" | "failed" | "testAddress">();
  const [asking, ask] = useState<Values>();
  const { values, wrong } = readNews(draft, limits);
  const reach = useReach(token, wrong.audience || wrong.coupon ? null : targetOf(draft));
  const count = typeof reach === "number" ? plural(locale, reach, t.reach) : t.counting;
  const counted = !wrong.audience && !wrong.coupon;
  // News can be sent before anyone turned it on
  const blocked = counted && (reach === 0 ? draft.kind !== "news" : !reach);

  const errorOf = (field: string, max: number) => {
    const problem = wrong[field];
    // Too long is said at once, and what is missing only after a try
    if (!problem || (problem !== "tooLong" && !tried)) return undefined;
    return problem === "tooLong" ? fill(t.tooLong, { max: formatNumber(locale, max) }) : t[problem];
  };
  const bodyError = errorOf("body", limits.body);
  const ready = () => {
    setTried(true);
    return Object.keys(wrong).length === 0;
  };
  const set = (next: Partial<NewsDraft>) => {
    write((now) => ({ ...now, ...next }));
    setTest(undefined);
  };
  async function sendMeOne() {
    if (!ready()) return;
    setTest("busy");
    const result = await sendTest(token, values);
    if (result.ok) return setTest("sent");
    setTest(result.error.code === "test_address" ? "testAddress" : "failed");
  }

  return (
    <>
      <form
        noValidate
        aria-labelledby={`${id}-title`}
        className={PANEL}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready() && !blocked) ask(values);
        }}
      >
        <div>
          <h2 id={`${id}-title`} className="text-xl font-extrabold">
            {t.title}
          </h2>
        </div>
        <EmailAudience
          token={token}
          emails={emails}
          draft={draft}
          errors={{
            audience: tried && wrong.audience ? t.nobody : undefined,
            coupon: tried && wrong.coupon ? dict.admin.emails.audience.pickCoupon : undefined,
          }}
          onChange={set}
        />
        <TextField
          id={`${id}-subject`}
          label={t.subject}
          lang="en"
          dir="ltr"
          value={draft.subject}
          error={errorOf("subject", limits.subject)}
          onChange={(e) => set({ subject: e.target.value })}
        />
        <NewsBody id={id} draft={draft} bodyError={bodyError} set={set} />
        <label className="flex w-fit items-center gap-2 font-bold text-ink">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={draft.hasLink}
            onChange={(e) => set({ hasLink: e.target.checked })}
          />
          {t.button}
        </label>
        {draft.hasLink && (
          <NewsLink id={id} draft={draft} errorOf={errorOf} limits={limits} set={set} />
        )}
        <div role="status">
          {test === "sent" && <AlertBanner tone="success">{t.tested}</AlertBanner>}
          {test === "failed" && <AlertBanner tone="danger">{t.testFailed}</AlertBanner>}
          {test === "testAddress" && <AlertBanner tone="danger">{t.testAddress}</AlertBanner>}
        </div>
        <div aria-live="polite">
          {counted && (
            <>
              <p className="font-bold text-ink">{reach === null ? t.countFailed : count}</p>
              {reach === 0 && <p className="text-sm text-ink-muted">{t.none[draft.kind]}</p>}
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={blocked}>
            {t.send}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={test === "busy"}
            onClick={() => void sendMeOne()}
          >
            {test === "busy" ? t.testing : t.test}
          </Button>
        </div>
      </form>
      {/* Outside the form: its own form would submit this one too */}
      {asking && (
        <ReauthDialog
          token={token}
          operations={[{ path: "/emails/news", values: asking }]}
          title={t.confirm}
          summary={
            <>
              <p>
                <bdi>{asking.subject}</bdi>
              </p>
              <p>{count}</p>
              {asking.coupon && (
                <p>
                  {dict.admin.emails.audience.coupon} <bdi>{asking.coupon}</bdi>
                </p>
              )}
            </>
          }
          risk={t.risk}
          problems={{ no_readers: t.noReaders, coupon_not_live: t.couponOver }}
          success={t.done}
          close={() => {
            ask(undefined);
            onChanged();
          }}
          finish={onSent}
        />
      )}
    </>
  );
}
