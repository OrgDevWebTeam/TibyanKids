import { useState } from "react";
import { AlertBanner, Dialog, buttonClasses } from "@tibyan/ui";
import { PlayIcon } from "@/features/dashboard/dashboard-icons";
import { type RecordedSession, recordingWatchUrl } from "@/features/sessions/recording-api";
import { type Dictionary } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";

// Past sessions · Watch recording: the video the teacher uploaded of a one-to-one session, which
// only the child's parent can watch, or of a group session, for the parents of all its children. The player gets a link that works for a few hours, asked for
// when the parent opens it (the API writes the viewing down).

type Props = {
  t: Dictionary["sessions"]["past"];
  closeLabel: string;
  childId: string;
  lesson: RecordedSession;
  title: string;
};

export function WatchRecording({ t, closeLabel, childId, lesson, title }: Props) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const watch = async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setOpen(true);
    setFailed(false);
    setLoading(true);
    const result = await recordingWatchUrl(session.token, childId, lesson);
    setLoading(false);
    if (result.ok) setUrl(result.data);
    else setFailed(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void watch()}
        className={`${buttonClasses("secondary")} self-start`}
      >
        <PlayIcon className="size-5" />
        {t.watch}
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          // A new link next time: this one stops working after a few hours
          setUrl(null);
        }}
        title={title}
        closeLabel={closeLabel}
      >
        {failed ? (
          <AlertBanner tone="danger">{t.watchFailed}</AlertBanner>
        ) : (
          <div className="flex flex-col gap-3">
            {url && !loading ? (
              // A teacher's own recording of a live session: there are no captions to give
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <video
                src={url}
                controls
                autoPlay
                playsInline
                controlsList="nodownload"
                onError={() => setFailed(true)}
                className="aspect-video w-full rounded-card bg-black"
              />
            ) : (
              <div
                role="status"
                className="grid aspect-video w-full place-items-center rounded-card bg-surface-muted text-sm font-medium"
              >
                {t.loadingVideo}
              </div>
            )}
            <p className="text-caption font-medium">
              {"groupSessionId" in lesson ? t.onlyGroup : t.onlyYou}
            </p>
          </div>
        )}
      </Dialog>
    </>
  );
}
