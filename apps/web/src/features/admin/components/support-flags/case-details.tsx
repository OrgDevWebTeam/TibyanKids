import type { Detail } from "@/features/admin/components/support-flags/flag-parts";
import { Link } from "react-router";
import type { Customer } from "@/features/admin/components/customers/action-fields";
import { Avatar } from "@/shared/components/frame-look";
import { type Result, link, panel, dot, useLabels, Account } from "./flag-parts";

type FlaggedAccountProps = {
  user: string | false | undefined;
  target: {
    type: "User" | "Child";
    name: string | null;
    id?: string;
    role?: Customer["role"];
    status?: Customer["status"];
  };
  role: string;
};

/** Whose flag it is, with the facts about the account. */
export function FlaggedAccount({ user, target, role }: FlaggedAccountProps) {
  const { t, c, locale } = useLabels();
  return (
    <section className={panel}>
      <div className="flex justify-between gap-2">
        <h2 className="text-lg font-bold">{t.flagged}</h2>
        {user && (
          <Link
            className={link}
            to={"/" + locale + "/admin/users/" + (target.role === "parent" ? "customers" : "staff")}
            state={{ accountDetail: user }}
          >
            {t.openUser}
          </Link>
        )}
      </div>
      <div className="flex items-center gap-3">
        {target.name && <Avatar name={target.name} size="top" letters={2} />}
        <div>
          <div className="font-bold">
            <Account target={target} />
          </div>
          {role}
        </div>
        {target.status && (
          <span
            className={
              "ms-auto rounded-md px-2 py-1 " +
              (target.status === "active" ? "bg-success-tint text-success" : "bg-surface-muted")
            }
          >
            {c[target.status]}
          </span>
        )}
      </div>
    </section>
  );
}

type WhyFlaggedProps = {
  flag: Detail;
  countries: Intl.DisplayNames;
  data: Result;
};

/** Why it was flagged, and what happened since. */
export function WhyFlagged({ flag, countries, data }: WhyFlaggedProps) {
  const { t, audit, date } = useLabels();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t.why}</h2>
      {flag.automatic ? (
        <>
          <p>{t.sharedLogin}</p>
          {flag.places && (
            <ul className="divide-y divide-line rounded-control border border-line">
              {flag.places.map((place, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 p-3">
                  <span className="font-bold">
                    {place.country ? countries.of(place.country) : t.unknownCountry}
                    {place.timeZone && (
                      <bdi className="block text-xs font-medium text-ink-muted">
                        {place.timeZone}
                      </bdi>
                    )}
                  </span>
                  {date(place.at)}
                </li>
              ))}
            </ul>
          )}
          <p className="text-ink-muted">{t.sharedLoginHelp}</p>
        </>
      ) : (
        <p className="whitespace-pre-wrap" dir="auto">
          {flag.description}
        </p>
      )}
      <details>
        <summary className="cursor-pointer text-primary">
          {t.audit}
          {dot}
          {data.events.length}
        </summary>
        <bdi>{flag.reference}</bdi>
        {data.events.map((ev, i) => (
          <p key={i}>
            {audit.actions[ev.action as keyof typeof audit.actions]}
            {dot}
            {date(ev.createdAt)}
          </p>
        ))}
      </details>
    </section>
  );
}
