import { fill } from "@/shared/utils/auth-rules";
import { AudioClip } from "@/shared/components/audio-clip";
import {
  type ReviewVoice,
  getRecording,
  getReviewVoice,
} from "@/features/parent/utils/review-audio";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

type Get = typeof getRecording;

/** Asks for a sound with the login of the moment it is played. */
const loader =
  (get: Get, childId: string, attemptId: string) => async (): Promise<ApiResult<Blob>> => {
    const session = getSession();
    if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
    return get(session.token, childId, attemptId);
  };

/** The child's recording of one ayah. */
export function RecordingClip({
  childId,
  attemptId,
  ayah,
}: {
  childId: string;
  attemptId: string;
  ayah: number;
}) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const values = { ayah: formatNumber(locale, ayah) };
  return (
    <AudioClip
      load={loader(getRecording, childId, attemptId)}
      playLabel={fill(t.play, values)}
      pauseLabel={fill(t.pause, values)}
    />
  );
}

/** What the teacher said: nothing when they left no voice, a line once it was deleted. */
export function TeacherVoice({
  childId,
  attemptId,
  voice,
}: {
  childId: string;
  attemptId: string | null;
  voice: ReviewVoice | null | undefined;
}) {
  const { dict } = useI18n();
  if (!voice || !attemptId) return null;
  if (!voice.available) {
    return (
      <p className="text-sm leading-5 font-medium text-ink-muted">{dict.quranProgress.voiceGone}</p>
    );
  }
  return (
    <AudioClip
      load={loader(getReviewVoice, childId, attemptId)}
      playLabel={dict.quranProgress.playVoice}
      pauseLabel={dict.quranProgress.pauseVoice}
    />
  );
}
