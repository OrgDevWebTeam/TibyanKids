import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  placementHistory,
  placementVersions,
  type HistoryEvent,
  type PlacementVersion,
} from "@/features/content/api/placement-items-api";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { fill, StatusTag, ApprovalLine, useLoaded, Failed, SEPARATOR } from "./placement-look";

/** What the team did to the item, in all its versions, the newest first, 50 at a time. */
export function PlacementHistory({ token, id }: { token: string; id: string }) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin.history;
  const [events, setEvents] = useState<HistoryEvent[]>();
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const read = useCallback(
    async (before?: string) => {
      setBusy(true);
      setFailed(false);
      const result = await placementHistory(token, id, before);
      setBusy(false);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      setEvents((now) => [...(before ? (now ?? []) : []), ...result.data.events]);
      setNext(result.data.next);
    },
    [token, id],
  );
  useEffect(() => {
    void read();
  }, [read]);

  if (failed && !events) return <Failed title={t.failed} retry={() => void read()} />;
  if (!events) return <Skeleton className="h-40 w-full rounded-card" />;
  if (!events.length) return <p className="text-ink-muted">{t.empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col divide-y divide-line">
        {events.map((event) => (
          <li key={event.id} className="flex flex-col gap-0.5 py-3">
            <span className="font-bold text-ink">
              {t.actions[event.action as keyof typeof t.actions] ?? event.action}
            </span>
            <span className="text-sm text-ink-muted">
              {fill(locale, t.who, {
                name: event.by?.name ?? t.gone,
                version: event.version ?? "",
              })}
              {SEPARATOR}
              <time dateTime={event.at}>
                {formatDate(locale, new Date(event.at), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
            </span>
            {!!event.fields.length && (
              <bdi className="text-sm text-ink-muted">
                {fill(locale, t.changed, { fields: event.fields.join(", ") })}
              </bdi>
            )}
          </li>
        ))}
      </ol>
      {failed && (
        <p role="alert" className="text-danger">
          {t.failed}
        </p>
      )}
      {next && (
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => void read(next)}
          className="self-start"
        >
          {t.older}
        </Button>
      )}
    </div>
  );
}

/** Every version of the item, the newest first, each one to open. */
export function PlacementVersions({
  token,
  id,
  open,
}: {
  token: string;
  id: string;
  /** A link to another version. */
  open: (version: PlacementVersion) => ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const load = useCallback(() => placementVersions(token, id), [token, id]);
  const { result, read } = useLoaded(load);
  if (!result) return <Skeleton className="h-40 w-full rounded-card" />;
  if (!result.ok) return <Failed title={t.versions.failed} retry={read} />;
  return (
    <ol className="flex flex-col divide-y divide-line">
      {result.data.versions.map((version) => (
        <li key={version.id} className="flex flex-wrap items-center gap-3 py-3">
          <span className="font-bold text-ink">
            {fill(locale, t.editor.version, { version: version.version })}
          </span>
          <StatusTag status={version.status} />
          <ApprovalLine version={version} />
          <span className="ms-auto">
            {version.id === id ? (
              <span className="text-sm font-bold text-ink-muted">{t.versions.current}</span>
            ) : (
              open(version)
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
