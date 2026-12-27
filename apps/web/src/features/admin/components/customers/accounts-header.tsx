import type { Dispatch, SetStateAction } from "react";
import { Button } from "@tibyan/ui";
import type { Action } from "@/features/admin/components/customer-actions";
import { UserPlusIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Page, dot } from "./account-look";

type AccountsHeaderProps = {
  title: string;
  data: Page | null | undefined;
  staff: boolean;
  setAction: Dispatch<SetStateAction<Action | undefined>>;
};

/** The title, and the button that adds a staff member. */
export function AccountsHeader({ title, data, staff, setAction }: AccountsHeaderProps) {
  const { dict, locale } = useI18n();
  const { customers: t, overview } = dict.admin;
  const s = dict.admin.staffModule;
  const n = (v: number) => v.toLocaleString(locale);
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-[2rem] font-bold">{title}</h1>
        {data && (
          <p className="text-sm text-ink-muted">
            {t.accounts} {n(data.accounts)}
            {staff ? (
              s.subtitle
            ) : (
              <>
                {dot}
                {overview.attention} {n(data.needAttention)}
              </>
            )}
          </p>
        )}
      </div>
      {staff && (
        <Button onClick={() => setAction({ kind: "create", rows: [] })}>
          <UserPlusIcon className="size-5" />
          {t.create}
        </Button>
      )}
    </header>
  );
}
