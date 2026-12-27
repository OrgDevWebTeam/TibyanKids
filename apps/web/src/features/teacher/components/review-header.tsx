import { StatusBadge } from "@tibyan/ui";
import { fill } from "@/shared/utils/session-format";
import { useI18n } from "@/shared/i18n/locale-data";

type ReviewHeaderProps = {
  name: string;
  title: string;
  level: string | null | undefined;
  child: string;
  open: boolean;
};

/** Whose recitation it is, and its state. */
export function ReviewHeader({ name, title, level, child, open }: ReviewHeaderProps) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation;
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-lg font-bold text-on-secondary lg:size-14"
        >
          {name.charAt(0)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl leading-9 font-bold text-ink">{title}</h1>
          <p className="text-sm leading-5 font-medium text-ink-muted">
            {level ? fill(t.subtitle, { child, level }) : name}
          </p>
        </div>
      </div>
      <div className="shrink-0 self-start">
        <StatusBadge tone={open ? "warning" : "success"}>
          {open ? t.waiting : t.reviewed}
        </StatusBadge>
      </div>
    </header>
  );
}
