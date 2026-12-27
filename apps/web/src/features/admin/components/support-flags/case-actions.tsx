import type { Dispatch, SetStateAction, FormEvent } from "react";
import { type Person, AssignmentFields } from "@/features/admin/components/support-flags";
import type { Detail } from "@/features/admin/components/support-flags/flag-parts";
import { Link } from "react-router";
import { AlertBanner, Button } from "@tibyan/ui";
import { field, type Customer } from "@/features/admin/components/customers/action-fields";
import { CheckIcon, PauseIcon } from "@/shared/components/dashboard-icons";
import { type Result, link, panel, dot, useLabels } from "./flag-parts";

type CaseResultProps = {
  resolution: { by: Person; at: string; outcome: string; note: string };
};

/** How the case ended. */
export function CaseResult({ resolution }: CaseResultProps) {
  const { t, name, date } = useLabels();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold text-success">{t.resolved}</h2>
      <strong dir="auto">
        {Object.hasOwn(t.outcomes, resolution.outcome)
          ? t.outcomes[resolution.outcome as keyof typeof t.outcomes]
          : resolution.outcome}
      </strong>
      <p className="whitespace-pre-wrap">{resolution.note}</p>
      <p>
        {t.by}
        {dot}
        {name(resolution.by)}
        {dot}
        {date(resolution.at)}
      </p>
    </section>
  );
}

type CaseOwnerProps = {
  free: boolean;
  busy: boolean;
  mutate: (suffix: string, body: Record<string, unknown>) => Promise<void>;
  self: string;
  data: Result;
  flag: Detail;
};

/** Who handles the case. */
export function CaseOwner({ free, busy, mutate, self, data, flag }: CaseOwnerProps) {
  const { t, adminName } = useLabels();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{free ? t.assign : t.manage}</h2>
      {free ? (
        <>
          <p>{t.not_assigned}</p>
          <Button
            className="w-full"
            disabled={busy}
            onClick={() => void mutate("", { owner: self })}
          >
            {t.take}
          </Button>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void mutate("", { owner: new FormData(e.currentTarget).get("owner") });
            }}
          >
            <label>
              {t.other}
              <select className={field} name="owner" required defaultValue="">
                <option value="" disabled>
                  {t.selectAdmin}
                </option>
                {data.owners
                  .filter((o) => o.id !== self)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {adminName(o)}
                    </option>
                  ))}
              </select>
            </label>
            <Button variant="secondary" type="submit" disabled={busy}>
              {t.assign}
            </Button>
          </form>
        </>
      ) : (
        <AlertBanner
          tone="info"
          title={t.handledBy + " " + (flag.owner ? adminName(flag.owner) : "")}
        >
          {t.not_owner}
        </AlertBanner>
      )}
    </section>
  );
}

type CaseActionsProps = {
  submit: (e: FormEvent<HTMLFormElement>, suffix: string) => void;
  flag: Detail;
  data: Result;
  busy: boolean;
  user: string | false | undefined;
  self: string;
  target: {
    type: "User" | "Child";
    name: string | null;
    id?: string;
    role?: Customer["role"];
    status?: Customer["status"];
  };
  confirmSuspension: () => Promise<void>;
  fail: Dispatch<SetStateAction<string>>;
  setMissing: Dispatch<SetStateAction<boolean>>;
  resolve: Dispatch<SetStateAction<boolean>>;
};

/** The status, and what can be done. */
export function CaseActions({
  submit,
  flag,
  data,
  busy,
  user,
  self,
  target,
  confirmSuspension,
  fail,
  setMissing,
  resolve,
}: CaseActionsProps) {
  const { t, c, locale, recovery } = useLabels();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t.manage}</h2>
      <form className="grid gap-4" onSubmit={(e) => submit(e, "")}>
        <AssignmentFields flag={flag} owners={data.owners} />
        <label>
          {c.status}
          <select
            className={field}
            name="start"
            defaultValue={flag.status}
            disabled={flag.status !== "open"}
          >
            {flag.status === "open" && <option value="open">{t.open}</option>}
            <option value="in_progress">{t.in_progress}</option>
          </select>
        </label>
        <Button variant="secondary" type="submit" disabled={busy}>
          {t.save}
        </Button>
      </form>
      {user && user !== self && (target.status === "active" || target.status === "pending") && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={busy}
          onClick={() => void confirmSuspension()}
        >
          <PauseIcon className="size-4" />
          {t.suspend}
        </Button>
      )}
      {user && target.role === "parent" && target.status === "active" && (
        <Link
          className={"block text-center " + link}
          to={"/" + locale + "/admin/users/customers"}
          state={{
            accountDetail: user,
            recovery: true,
            flagId: flag.id,
          }}
        >
          {recovery.open}
        </Link>
      )}
      <Button
        disabled={busy}
        className="w-full"
        onClick={() => {
          fail("");
          setMissing(false);
          resolve(true);
        }}
      >
        <CheckIcon className="size-4" />
        {t.withNote}
      </Button>
    </section>
  );
}
