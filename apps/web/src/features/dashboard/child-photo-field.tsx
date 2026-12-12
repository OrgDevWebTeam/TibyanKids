import { CircleAlertIcon } from "@tibyan/ui";
import { type ChangeEvent, useId, useRef, useState } from "react";
import { PencilIcon, PlusIcon } from "./dashboard-icons";

// The design's "Photo upload" (Figma "Parent Dashboard": Add Child, and Change photo on Child
// Profile): a 64px round slot, dashed with a plus while empty; with a photo, a selected border and
// an edit badge. Only the parent adds or changes the child's photo. The ready-made avatars beside
// the slot come with their API. The page that shows the field sends the photo.
//
// The preview is drawn on a canvas from the decoded picture, never given to the page as an address
// (CodeQL "DOM text reinterpreted as HTML"), so a file can only ever show as pixels. A file that
// does not decode as a picture gets the wrong-file message, whatever its name says.

export type ChildPhotoText = {
  heading: string;
  optional: string;
  /** Under the heading before a photo is chosen, and after. */
  empty: string;
  added: string;
  upload: string;
  change: string;
  wrongFile: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png"];
/** The 64px slot, drawn at twice its size so it stays sharp on dense screens. */
const PREVIEW_SIZE = 128;

/** The picture in the file, or nothing if it is not one this field takes. */
async function decode(file: File): Promise<ImageBitmap | undefined> {
  if (!TYPES.includes(file.type) || file.size > MAX_BYTES) return undefined;
  return createImageBitmap(file).catch(() => undefined);
}

/** Fills the canvas with the middle square of the picture, as the round avatar shows it. */
function drawCover(canvas: HTMLCanvasElement | null, picture: ImageBitmap) {
  const context = canvas?.getContext("2d");
  if (!context) return;
  const side = Math.min(picture.width, picture.height);
  context.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
  context.drawImage(
    picture,
    (picture.width - side) / 2,
    (picture.height - side) / 2,
    side,
    side,
    0,
    0,
    PREVIEW_SIZE,
    PREVIEW_SIZE,
  );
}

/** The design's edit badge on a photo: the brand, a 2px surface border, at the end of its foot. */
export function PhotoEditBadge() {
  return (
    <span
      aria-hidden="true"
      className="absolute -end-0.5 -bottom-0.5 grid size-7 place-items-center rounded-full border-2 border-surface bg-primary text-on-primary"
    >
      <PencilIcon className="size-3.5" />
    </span>
  );
}

type ChildPhotoFieldProps = {
  text: ChildPhotoText;
  /** The photo the child has now, as an address only this page knows. */
  photo?: string;
  /** A picture the parent chose; not called for a file the field does not take. */
  onChoose: (photo: File) => void;
};

export function ChildPhotoField({ text, photo, onChoose }: ChildPhotoFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [chosen, setChosen] = useState(false);
  const [wrongFile, setWrongFile] = useState(false);
  const hasPhoto = chosen || photo !== undefined;

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared, so picking the same file again still counts.
    event.target.value = "";
    if (!file) return;
    const picture = await decode(file);
    setWrongFile(!picture);
    if (!picture) return;
    drawCover(canvas.current, picture);
    picture.close();
    setChosen(true);
    onChoose(file);
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span id={`${id}-label`} className="leading-6 font-bold text-ink">
            {text.heading}
          </span>
          <span className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {text.optional}
          </span>
        </div>
        <p
          id={`${id}-help`}
          className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6"
        >
          {chosen ? text.added : text.empty}
        </p>
      </div>
      <button
        type="button"
        aria-label={hasPhoto ? text.change : text.upload}
        aria-describedby={`${id}-help`}
        onClick={() => input.current?.click()}
        className={[
          "relative grid size-16 shrink-0 place-items-center rounded-full",
          "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
          hasPhoto
            ? "border-2 border-primary bg-secondary"
            : "border-2 border-dashed border-control bg-surface text-link hover:bg-background active:bg-secondary",
        ].join(" ")}
      >
        {/* Always there, so the picture can be drawn on it; shown once there is one. */}
        <canvas
          ref={canvas}
          width={PREVIEW_SIZE}
          height={PREVIEW_SIZE}
          aria-hidden="true"
          className={chosen ? "size-full rounded-full" : "hidden"}
        />
        {!chosen && photo && (
          <img src={photo} alt="" className="size-full rounded-full object-cover" />
        )}
        {hasPhoto ? <PhotoEditBadge /> : <PlusIcon className="size-6" />}
      </button>
      <div role="alert" className="empty:hidden">
        {wrongFile && (
          <p className="flex items-start gap-1.5 text-caption font-medium text-danger">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{text.wrongFile}</span>
          </p>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        hidden
        onChange={(event) => void choose(event)}
      />
    </div>
  );
}
