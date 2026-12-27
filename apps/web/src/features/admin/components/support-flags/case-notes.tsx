import type { Person } from "@/features/admin/components/support-flags";
import type { Detail } from "@/features/admin/components/support-flags/flag-parts";
import type { FormEvent } from "react";
import { Button } from "@tibyan/ui";
import { field } from "@/features/admin/components/customers/action-fields";
import { Avatar } from "@/shared/components/frame-look";
import { panel, dot, useLabels } from "./flag-parts";

type CaseNotesProps = {
  flag: Detail;
  resolution: { by: Person; at: string; outcome: string; note: string } | null;
  mine: boolean;
  submit: (e: FormEvent<HTMLFormElement>, suffix: string) => void;
  busy: boolean;
};

/** The private notes. */
export function CaseNotes({ flag, resolution, mine, submit, busy }: CaseNotesProps) {
  const { t, name, date } = useLabels();
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t.notes}</h2>
      {!flag.notes.length && <p className="text-ink-muted">{t.noNotes}</p>}

      {flag.notes.map((note, i) => (
        <article key={i} className="flex gap-3">
          <Avatar name={name(note.author)} size="top" letters={2} />
          <div>
            <strong>
              {name(note.author)}
              {dot}
              {date(note.at)}
            </strong>
            <p className="whitespace-pre-wrap" dir="auto">
              {note.text}
            </p>
          </div>
        </article>
      ))}
      {!resolution && mine && (
        <form className="grid gap-3" onSubmit={(e) => submit(e, "/notes")}>
          <label className="font-bold">
            {t.note}
            <textarea
              placeholder={t.private}
              aria-label={t.note}
              className={field}
              name="text"
              maxLength={2000}
              required
            />
          </label>
          <Button className="justify-self-start" type="submit" disabled={busy} variant="secondary">
            {t.note}
          </Button>
        </form>
      )}
    </section>
  );
}
