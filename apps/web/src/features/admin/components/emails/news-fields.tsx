import { TextField } from "@tibyan/ui";
import type { NewsDraft } from "@/features/admin/utils/emails";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

type NewsBodyProps = {
  id: string;
  draft: NewsDraft;
  bodyError: string | undefined;
  set: (next: Partial<NewsDraft>) => void;
};

/** The text of the news. */
export function NewsBody({ id, draft, bodyError, set }: NewsBodyProps) {
  const { dict } = useI18n();
  const t = dict.admin.emails.news;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-body`} className="leading-6 font-bold text-ink">
        {t.body}
      </label>
      <textarea
        id={`${id}-body`}
        lang="en"
        dir="ltr"
        rows={8}
        value={draft.body}
        aria-invalid={bodyError ? true : undefined}
        aria-describedby={`${id}-body-help`}
        className={`w-full rounded-control border-2 border-control bg-surface px-4 py-3 leading-6 font-medium text-ink hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`}
        onChange={(e) => set({ body: e.target.value })}
      />
      <p
        id={`${id}-body-help`}
        className={`text-caption ${bodyError ? "font-medium text-danger" : "text-ink-muted"}`}
      >
        {bodyError ?? t.bodyHelp}
      </p>
    </div>
  );
}

type NewsLinkProps = {
  id: string;
  draft: NewsDraft;
  errorOf: (field: string, max: number) => string | undefined;
  limits: Record<"url" | "label" | "body" | "subject" | "people", number>;
  set: (next: Partial<NewsDraft>) => void;
};

/** A button of the email, with its address. */
export function NewsLink({ id, draft, errorOf, limits, set }: NewsLinkProps) {
  const { dict } = useI18n();
  const t = dict.admin.emails.news;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <TextField
        id={`${id}-label`}
        label={t.label}
        lang="en"
        dir="ltr"
        value={draft.label}
        error={errorOf("label", limits.label)}
        onChange={(e) => set({ label: e.target.value })}
      />
      <TextField
        id={`${id}-url`}
        type="url"
        dir="ltr"
        label={t.url}
        hint={t.urlHelp}
        value={draft.url}
        error={errorOf("url", limits.url)}
        onChange={(e) => set({ url: e.target.value })}
      />
    </div>
  );
}
