import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertBanner, Button, TextField } from "@tibyan/ui";
import {
  codeProblem,
  confirmTwoStep,
  getTwoStep,
  sendTwoStepCode,
  type CodeProblem,
  type TwoStepState,
} from "@/features/admin/utils/server-settings";
import { CircleCheckIcon } from "@/shared/components/dashboard-icons";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// 2-step verification can be turned on only once a code reached this admin. Otherwise a wrong address or
// email setting could lock everybody out.

/** Asks for the emailed code before the change. */
export function TwoStep({
  token,
  on,
  children,
}: {
  token: string;
  /** It is on now, or about to be. */
  on: boolean;
  children: (confirmed: boolean) => ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.settings.twoStep;
  const [state, load] = useState<TwoStepState | null>();
  // undefined: no code was asked for
  const [sent, setSent] = useState<boolean>();
  const [code, type] = useState("");
  const [busy, wait] = useState(false);
  const [problem, fail] = useState<CodeProblem>();

  useEffect(() => {
    let live = true;
    void getTwoStep(token).then((result) => {
      if (live) load(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [token]);

  async function send() {
    if (busy) return;
    wait(true);
    fail(undefined);
    const result = await sendTwoStepCode(token);
    wait(false);
    if (!result.ok) return fail(codeProblem(result.error));
    setSent(result.data.sent);
    type("");
  }
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy || !state || !/^\d{6}$/.test(code)) return;
    wait(true);
    fail(undefined);
    const result = await confirmTwoStep(token, code);
    wait(false);
    if (!result.ok) return fail(codeProblem(result.error));
    load({ ...state, confirmed: result.data.confirmed });
    setSent(undefined);
  }

  return (
    <div className="space-y-3">
      {children(state?.confirmed === true)}
      {state === null && <AlertBanner tone="danger">{t.loadError}</AlertBanner>}
      {state && !state.confirmed && (
        <form
          onSubmit={(e) => void confirm(e)}
          noValidate
          className="space-y-3 rounded-control bg-background p-4 text-sm"
        >
          <p className="font-bold">{on ? t.confirmAgain : t.confirmFirst}</p>
          <p className="[overflow-wrap:anywhere]">
            {t.address} <bdi className="font-bold">{state.email}</bdi>
          </p>
          {sent !== undefined && (
            <>
              <p role="status">{sent ? t.sent : t.testAddress}</p>
              <TextField
                id="two-step-code"
                label={t.code}
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                disabled={busy}
                value={code}
                onChange={(e) => {
                  type(e.target.value.replace(/\D/g, ""));
                  fail(undefined);
                }}
              />
            </>
          )}
          {problem && <AlertBanner tone="danger">{t.problems[problem]}</AlertBanner>}
          <div className="flex flex-wrap gap-3">
            {sent !== undefined && (
              <Button type="submit" disabled={code.length !== 6} loading={busy}>
                {t.confirm}
              </Button>
            )}
            <Button
              type="button"
              variant={sent === undefined ? undefined : "ghost"}
              disabled={busy}
              onClick={() => void send()}
            >
              {sent === undefined ? t.send : t.resend}
            </Button>
          </div>
        </form>
      )}
      {state?.confirmed && (
        <p className="flex items-start gap-2 text-sm [overflow-wrap:anywhere] text-success">
          <CircleCheckIcon className="size-5 shrink-0" />
          <span>
            {t.reaches} <bdi>{state.email}</bdi>
          </span>
        </p>
      )}
      {!!state?.unreachable && (
        <AlertBanner tone="warning">{plural(locale, state.unreachable, t.unreachable)}</AlertBanner>
      )}
    </div>
  );
}
