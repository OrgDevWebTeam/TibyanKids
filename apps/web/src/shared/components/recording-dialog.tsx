import { AlertBanner, Dialog } from "@tibyan/ui";
import { type Dictionary } from "@/shared/i18n/locale-data";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  t: Dictionary["sessions"]["past"];
  /** Null until the API gives the link. */
  url: string | null;
  failed: boolean;
  /** The player could not load or play the video. */
  onFailed: () => void;
  /** Who can watch it, under the video. */
  note: string;
};

/** The player of a session's video, for the parent and for the platform admin. */
export function RecordingDialog({
  open,
  onClose,
  title,
  closeLabel,
  t,
  url,
  failed,
  onFailed,
  note,
}: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={title} closeLabel={closeLabel}>
      {failed ? (
        <AlertBanner tone="danger">{t.watchFailed}</AlertBanner>
      ) : (
        <div className="flex flex-col gap-3">
          {url ? (
            // A teacher's own recording of a live session: there are no captions to give
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video
              src={url}
              controls
              autoPlay
              playsInline
              controlsList="nodownload"
              onError={onFailed}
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
          <p className="text-caption font-medium">{note}</p>
        </div>
      )}
    </Dialog>
  );
}
