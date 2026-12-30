import { type IconProps, CheckIcon, CircleAlertIcon } from "@/shared/components/dashboard-icons";
import type { ReactNode, RefObject, Dispatch, SetStateAction } from "react";
import { Button } from "@tibyan/ui";
import { EyeIcon, EyeOffIcon } from "@/shared/components/sign-in-icons";
import { useI18n } from "@/shared/i18n/locale-data";

type GateTitleProps = {
  lockShown: boolean;
  badge: { Icon: ({ className }: IconProps) => ReactNode; look: string };
  success: boolean;
  ids: { title: string; body: string; field: string; note: string };
  byGoogle: boolean;
  /** Other words for another use of the gate: "Forgot your PIN?" (2026-12-30). */
  words?: GateWords;
};

export type GateWords = { title: string; body: string; googleBody: string; opened: string };

/** What the gate is for, or that it opened. */
export function GateTitle({ lockShown, badge, success, ids, byGoogle, words }: GateTitleProps) {
  const { dict } = useI18n();
  const t = dict.parentGate;
  const said = words ?? {
    title: t.title,
    body: t.body,
    googleBody: t.google.body,
    opened: t.taking,
  };
  return (
    <div
      className={`flex gap-3 pe-14 tablet:flex-col tablet:items-start tablet:gap-4 tablet:pe-0 ${
        lockShown ? "items-center" : "items-start"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-12 shrink-0 place-items-center rounded-full tablet:size-16 ${badge.look}`}
      >
        <badge.Icon className="size-6 tablet:size-8" />
      </span>
      <div
        className="flex min-w-0 flex-col gap-0.5 tablet:gap-2"
        role={success ? "status" : undefined}
      >
        <h2
          id={ids.title}
          className="text-lg leading-6 font-bold rtl:leading-7 tablet:text-xl tablet:leading-7 tablet:rtl:leading-8"
        >
          {success ? t.unlocked : said.title}
        </h2>
        <p
          id={ids.body}
          className={`text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6 tablet:text-base tablet:leading-6 tablet:rtl:leading-7 ${
            lockShown ? "hidden tablet:block" : ""
          }`}
        >
          {success ? said.opened : byGoogle ? said.googleBody : said.body}
        </p>
      </div>
    </div>
  );
}

type GatePasswordProps = {
  ids: { title: string; body: string; field: string; note: string };
  locked: boolean;
  error: string;
  field: RefObject<HTMLInputElement | null>;
  shown: boolean;
  password: string;
  success: boolean;
  status: Status;
  setPassword: Dispatch<SetStateAction<string>>;
  setStatus: Dispatch<SetStateAction<Status>>;
  setShown: Dispatch<SetStateAction<boolean>>;
  lockShown: boolean;
};

/** The parent's password. */
export function GatePassword({
  ids,
  locked,
  error,
  field,
  shown,
  password,
  success,
  status,
  setPassword,
  setStatus,
  setShown,
  lockShown,
}: GatePasswordProps) {
  const { dict } = useI18n();
  const t = dict.parentGate;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={ids.field} className="leading-6 font-bold">
        {t.label}
      </label>
      <div
        className={`flex h-control items-center rounded-control border-2 ps-4 pe-1 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus ${
          locked ? "bg-[var(--tibyan-sunken)]" : "bg-surface"
        } ${error ? "border-danger" : "border-control focus-within:border-primary"}`}
      >
        <input
          ref={field}
          id={ids.field}
          type={shown ? "text" : "password"}
          dir={password ? "ltr" : undefined}
          // Never filled in by the browser: the child would only have to press Confirm.
          autoComplete="new-password"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={t.placeholder}
          value={password}
          disabled={locked || success}
          readOnly={status === "checking"}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.note}
          onChange={(event) => {
            setPassword(event.target.value);
            if (status === "wrong" || status === "failed") setStatus("typing");
          }}
          className="min-w-0 flex-1 bg-transparent leading-6 font-medium placeholder:text-ink-muted focus:outline-none disabled:placeholder:text-ink-disabled"
        />
        <button
          type="button"
          aria-controls={ids.field}
          aria-pressed={shown}
          aria-label={shown ? dict.auth.hidePassword : dict.auth.showPassword}
          disabled={locked || success}
          onClick={() => setShown((value) => !value)}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted focus-visible:outline-3 focus-visible:outline-focus"
        >
          {shown ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
        </button>
      </div>
      <p
        id={ids.note}
        aria-live="polite"
        className={`items-center gap-1.5 text-caption font-medium ${
          lockShown ? "hidden tablet:flex" : "flex"
        } ${error ? "text-danger" : locked ? "text-ink-disabled" : "text-ink-muted"}`}
      >
        {error && <CircleAlertIcon className="size-4 shrink-0" />}
        {error || t.hint}
      </p>
    </div>
  );
}

type GateButtonsProps = {
  success: boolean;
  close: () => void | undefined;
  byGoogle: boolean;
  status: Status;
  locked: boolean;
  password: string;
};

/** Cancel and confirm. */
export function GateButtons({
  success,
  close,
  byGoogle,
  status,
  locked,
  password,
}: GateButtonsProps) {
  const { dict } = useI18n();
  const t = dict.parentGate;
  return (
    <div className="flex justify-end gap-3">
      {success ? (
        <span className="inline-flex min-h-control items-center gap-2 rounded-button bg-success px-6 font-bold text-on-primary shadow-[inset_0_-4px_0_var(--tibyan-success-edge)]">
          <CheckIcon className="size-5" />
          {t.opening}
        </span>
      ) : (
        <>
          <Button variant="ghost" onClick={close}>
            {t.cancel}
          </Button>
          {!byGoogle && (
            <Button
              type="submit"
              loading={status === "checking"}
              disabled={locked || password === ""}
            >
              {t.confirm}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

export type Status = "typing" | "checking" | "wrong" | "failed" | "locked" | "success";
