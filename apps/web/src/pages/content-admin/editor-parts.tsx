import { useId, useRef, useState, type DragEvent } from "react";
import { type SavedVideo, VIDEO_ACCEPT } from "@/features/content-admin/add-planet";
import {
  AGE_BANDS,
  LEVELS,
  type AgeBand,
  type Level,
  ageLabel,
} from "@/features/content-admin/content-list";
import { MOST_OUTCOMES } from "@/features/content-admin/story-editor";
import {
  CircleCheckIcon,
  CloseIcon,
  DownloadIcon,
  LoaderCircleIcon,
  PlayIcon,
  TargetIcon,
  TrashIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { FieldNote, FormSelect } from "./form-parts";
import { CARD, CardHeading } from "./planet-form";
import { type VideoError } from "./video-card";

// The Content editor's own parts (tibyan v2, "content admin", 119-4329): the video with its drop
// zone and the file under it, the outcomes, and the Tags card with the age band and the level.

const MB = 1024 * 1024;
const REQUIRED_SIGN = "*";
const withRequired = (word: string) => ` (${word})`;

/** A section title with Ola's red star, which says "required" to a screen reader. */
export function Required({ text }: { text: string }) {
  const { dict } = useI18n();
  return (
    <>
      {text}
      <span aria-hidden="true" className="ms-1 text-danger">
        {REQUIRED_SIGN}
      </span>
      <span className="sr-only">{withRequired(dict.contentAdmin.editor.required)}</span>
    </>
  );
}

/**
 * "Video · optional": the drop zone stays, and the video is the row under it with its size, a
 * green tick once it is ready, and the bin.
 */
export function EditorVideo({
  video,
  uploading,
  error,
  onPick,
  onRemove,
}: {
  video: SavedVideo | null;
  /** The name of the file being sent. */
  uploading: string | null;
  error: VideoError | "removeFailed" | null;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const v = dict.contentAdmin.add.planetLesson.video;
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const busy = uploading !== null;

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) onPick(file);
  }

  const fileName = uploading ?? video?.fileName ?? null;
  const size =
    video?.size && !uploading
      ? v.sizeMb.replace("{size}", formatNumber(locale, Math.max(1, Math.round(video.size / MB))))
      : null;
  const working = busy || video?.status === "processing";

  return (
    <section className="flex flex-col gap-3" aria-labelledby="editor-video">
      <h3 id="editor-video" className="leading-6 font-bold text-ink">
        {e.video}
      </h3>
      <input
        ref={picker}
        type="file"
        accept={VIDEO_ACCEPT}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={`flex flex-col items-center gap-2 rounded-card border-2 border-dashed px-4 py-7 text-center ${
          dragging ? "border-primary bg-secondary" : "border-primary/30 bg-secondary/50"
        }`}
      >
        <DownloadIcon className="size-6 text-primary" />
        <p className="text-[13px] leading-5 font-bold text-ink">
          {e.dropLead}{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => picker.current?.click()}
            className={`rounded-sm hover:text-primary ${FOCUS_RING}`}
          >
            {e.browse}
          </button>
        </p>
        <p className="text-[13px] leading-5 font-medium text-ink-muted">{e.formats}</p>
      </div>

      {fileName && (
        <div className="flex items-center gap-3 rounded-card border border-line bg-surface px-3 py-2.5">
          <PlayIcon className="size-5 shrink-0 text-primary" />
          <div className="flex min-w-0 flex-1 flex-col">
            <bdi className="truncate text-[13px] leading-5 font-bold text-ink">{fileName}</bdi>
            <p className="text-[13px] leading-5 font-medium text-ink-muted">
              {[size, e.videoKind].filter(Boolean).join(" · ")}
            </p>
          </div>
          <p role="status" className="flex shrink-0">
            {working ? (
              <>
                <LoaderCircleIcon className="size-5 text-primary motion-safe:animate-spin" />
                <span className="sr-only">{busy ? v.uploading : v.processing}</span>
              </>
            ) : video?.status === "ready" ? (
              <>
                <CircleCheckIcon className="size-5 text-success" />
                <span className="sr-only">{v.ready}</span>
              </>
            ) : (
              <span className="text-[13px] leading-5 font-medium text-danger">{v.failed}</span>
            )}
          </p>
          <button
            type="button"
            disabled={busy}
            aria-label={e.removeVideo.replace("{name}", fileName)}
            onClick={onRemove}
            className={`grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-secondary hover:text-ink ${FOCUS_RING}`}
          >
            <TrashIcon className="size-5" />
          </button>
        </div>
      )}
      {error && <FieldNote id={id} error={error === "removeFailed" ? e.removeFailed : v[error]} />}
    </section>
  );
}

/** "Outcomes": what the child should understand, one line each, with × and "+ Add outcome". */
export function OutcomeList({
  outcomes,
  onChange,
}: {
  outcomes: string[];
  onChange: (next: string[]) => void;
}) {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const list = useRef<HTMLUListElement>(null);
  const number = (index: number) => formatNumber(locale, index + 1);

  function add() {
    onChange([...outcomes, ""]);
    // The new line is ready to write in
    requestAnimationFrame(() =>
      list.current?.querySelector<HTMLInputElement>("li:last-child input")?.focus(),
    );
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 leading-6 font-bold text-ink">
        <Required text={e.outcomes} />
      </legend>
      {outcomes.length > 0 && (
        <ul ref={list} className="flex flex-col gap-2">
          {outcomes.map((outcome, index) => (
            // The list only grows at its end or loses a line, so the place is a steady key
            <li
              key={index}
              className="flex items-center gap-3 rounded-xl bg-secondary/50 ps-3 pe-1"
            >
              <TargetIcon className="size-4 shrink-0 text-primary" />
              <input
                value={outcome}
                maxLength={200}
                aria-label={e.outcomeLabel.replace("{n}", number(index))}
                onChange={(event) =>
                  onChange(outcomes.map((item, at) => (at === index ? event.target.value : item)))
                }
                className={`min-h-11 min-w-0 flex-1 rounded-sm bg-transparent text-[13px] leading-5 font-medium text-ink ${FOCUS_RING}`}
              />
              <button
                type="button"
                aria-label={e.removeOutcome.replace("{n}", number(index))}
                onClick={() => onChange(outcomes.filter((_, at) => at !== index))}
                className={`grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-secondary hover:text-ink ${FOCUS_RING}`}
              >
                <CloseIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {outcomes.length < MOST_OUTCOMES && (
        <button
          type="button"
          onClick={add}
          className={`self-start rounded-sm text-[13px] leading-6 font-bold text-primary underline underline-offset-4 ${FOCUS_RING}`}
        >
          {e.addOutcome}
        </button>
      )}
    </fieldset>
  );
}

/** Tags: the age band and the level, both needed before review, and the story's planet. */
export function TagsCard({
  age,
  level,
  onAge,
  onLevel,
}: {
  age: AgeBand;
  level: Level | null;
  onAge: (age: AgeBand) => void;
  onLevel: (level: Level) => void;
}) {
  const { dict, locale } = useI18n();
  const e = dict.contentAdmin.editor;
  const add = dict.contentAdmin.add;
  return (
    <section className={CARD} aria-labelledby="editor-tags">
      <CardHeading id="editor-tags" title={e.tags} sub={e.tagsSub} />
      <div className="grid grid-cols-2 gap-3">
        <FormSelect
          label={add.age}
          value={age}
          options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
          onChange={onAge}
        />
        <FormSelect
          label={dict.contentAdmin.content.level}
          placeholder={e.levelPlaceholder}
          value={level}
          options={LEVELS.map((value, index) => ({
            value,
            label: add.planetLesson.levelOption.replace("{n}", formatNumber(locale, index + 1)),
          }))}
          onChange={onLevel}
        />
      </div>
      <p className="text-[13px] leading-5 font-medium text-ink-muted">{e.planetLine}</p>
    </section>
  );
}
