import type { Detail } from "@/features/admin/components/staff-parts";
import { Button } from "@tibyan/ui";
import type { ReactNode } from "react";
import { changesOf, type Action } from "./customer-actions";
import { type Customer } from "@/features/admin/components/customers/action-fields";
import { dot, useLabels } from "./staff-parts";

type StaffHeaderProps = {
  avatar: (name: string) => ReactNode;
  name: string;
  u: Detail;
  customer: boolean;
  recover: (() => void) | undefined;
  invite: ((row: Customer) => void) | undefined;
  inviting: boolean | undefined;
  act: (a: Action) => void;
  id: string;
  self: string;
};

/** The person's name, with what can be done. */
export function StaffHeader({
  avatar,
  name,
  u,
  customer,
  recover,
  invite,
  inviting,
  act,
  id,
  self,
}: StaffHeaderProps) {
  const { t, roles, recovery } = useLabels();
  return (
    <header className="flex flex-wrap items-center gap-4">
      {avatar(name)}
      <div className="min-w-0 flex-1 break-words">
        <h1 className="text-2xl font-bold">{name}</h1>
        <span className="rounded-control bg-secondary px-2 text-on-secondary">{t[u.status]}</span>
        {dot}
        {!customer && roles[u.role] + dot}
        <bdi>{u.email}</bdi>
        {dot}
        <bdi>{u.id}</bdi>
      </div>
      {recover && u.role === "parent" && u.status === "active" && (
        <Button variant="secondary" onClick={recover}>
          {recovery.open}
        </Button>
      )}
      {invite && u.status === "pending" && (
        <Button variant="secondary" loading={inviting} onClick={() => invite(u)}>
          {t.invite}
        </Button>
      )}
      <Button variant="secondary" onClick={() => act({ kind: "export", rows: [u] })}>
        {t.export}
      </Button>
      {id !== self &&
        changesOf[u.status].map((kind) => (
          <Button
            key={kind}
            variant={kind === "deactivate" ? "secondary" : kind === "delete" ? "danger" : undefined}
            onClick={() => act({ kind, rows: [u] })}
          >
            {t[kind]}
          </Button>
        ))}
    </header>
  );
}
