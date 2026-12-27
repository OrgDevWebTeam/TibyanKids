import type { RefObject, Dispatch, SetStateAction } from "react";
import { Button } from "@tibyan/ui";
import { Link } from "react-router";
import type { PlacementForm } from "@/features/content/utils/placement-form";
import type {
  BankProblem,
  LetterOption,
  PlacementMove,
  PlacementVersion,
  ReferenceAyah,
} from "@/features/content/api/placement-items-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { PlacementFields } from "@/features/content/components/placement-fields";
import { ItemTabs } from "@/features/content/components/placement-parts";
import { ApprovalLine, StatusTag, fill } from "@/features/content/components/placement-look";
import { getSession } from "@/shared/session/session-store";

type EditorTitleProps = {
  top: RefObject<HTMLDivElement | null>;
  base: string;
  title: string;
  version: PlacementVersion | null;
  form: PlacementForm;
};

/** The item's code, kind and status. */
export function EditorTitle({ top, base, title, version, form }: EditorTitleProps) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const e = t.editor;
  return (
    <div ref={top} className="flex scroll-mt-24 flex-col gap-3">
      <Link to={base} className={`self-start font-bold text-primary underline ${FOCUS_RING}`}>
        {e.back}
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-[2rem] leading-10 font-bold text-ink">
          <bdi>{title}</bdi>
        </h1>
        {version && (
          <>
            <span className="text-ink-muted">
              {fill(locale, e.version, { version: version.version })}
            </span>
            <StatusTag status={version.status} />
          </>
        )}
      </header>
      <p className="text-ink-muted">{t.kinds[form.kind]}</p>
      {version && <ApprovalLine version={version} details />}
    </div>
  );
}

type EditorTabsProps = {
  form: PlacementForm;
  change: (patch: Partial<PlacementForm>) => void;
  errors: Record<string, string>;
  readOnly: boolean;
  isNew: boolean;
  letters: { recordings: boolean; letters: LetterOption[] } | null;
  ayat: ReferenceAyah[] | null;
  version: PlacementVersion | null;
  tabs: number;
  base: string;
};

/** The item, its preview or its history. */
export function EditorTabs({
  form,
  change,
  errors,
  readOnly,
  isNew,
  letters,
  ayat,
  version,
  tabs,
  base,
}: EditorTabsProps) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  return (
    <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <PlacementFields
        form={form}
        change={change}
        errors={errors}
        readOnly={readOnly}
        isNew={isNew}
        letters={letters}
        ayat={ayat}
      />
      {version ? (
        <ItemTabs
          token={tokenOf()}
          id={version.id}
          version={tabs}
          open={(other) => (
            <Link
              to={`${base}/edit`}
              state={{ id: other.id }}
              className={`font-bold text-primary underline ${FOCUS_RING}`}
            >
              {fill(locale, t.versions.open, { version: other.version })}
            </Link>
          )}
        />
      ) : (
        <p className="rounded-card bg-surface p-6 text-ink-muted">{t.preview.saveFirst}</p>
      )}
    </div>
  );
}

type EditorActionsProps = {
  isNew: boolean;
  status: "draft" | "rejected" | "in_review" | "approved" | "published" | "archived";
  busy: boolean;
  dirty: boolean;
  save: () => Promise<boolean>;
  version: PlacementVersion | null;
  show: (next: Notice | null, found?: BankProblem[]) => void;
  move: (step: PlacementMove, done: Notice) => Promise<void>;
  setConfirming: Dispatch<SetStateAction<"publish" | "archive" | null>>;
  newVersion: () => Promise<void>;
};

/** What can be done with this version. */
export function EditorActions({
  isNew,
  status,
  busy,
  dirty,
  save,
  version,
  show,
  move,
  setConfirming,
  newVersion,
}: EditorActionsProps) {
  const { dict } = useI18n();
  const t = dict.placementAdmin;
  const e = t.editor;
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-3 border-t border-line bg-background/95 px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-card lg:border lg:px-4">
      {(isNew || CHANGEABLE.includes(status)) && (
        <>
          <Button
            variant={isNew ? "primary" : "secondary"}
            loading={busy}
            disabled={!isNew && !dirty}
            onClick={() => void save().then((ok) => ok && version && show("saved"))}
          >
            {e.save}
          </Button>
          {!isNew && (
            <Button loading={busy} onClick={() => void move("submit-review", "submitted")}>
              {e.submit}
            </Button>
          )}
        </>
      )}
      {(status === "in_review" || status === "approved") && !isNew && (
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => void move("withdraw", "withdrawn")}
        >
          {e.withdraw}
        </Button>
      )}
      {status === "approved" && (
        <Button loading={busy} onClick={() => setConfirming("publish")}>
          {e.publish}
        </Button>
      )}
      {status === "published" && (
        <Button loading={busy} onClick={() => void newVersion()}>
          {e.newVersion}
        </Button>
      )}
      {!isNew && ["draft", "rejected", "published"].includes(status) && (
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => setConfirming("archive")}
          className="ms-auto"
        >
          {e.archive}
        </Button>
      )}
    </div>
  );
}

/** The token of whoever is signed in. */
export const tokenOf = () => {
  const session = getSession();
  return session.status === "signed-in" ? session.token : "";
};

export type Notice =
  | "saved"
  | "submitted"
  | "withdrawn"
  | "published"
  | "archived"
  | "failed"
  | "codeTaken"
  | "conflict"
  | "missing";

export const CHANGEABLE = ["draft", "rejected"];
