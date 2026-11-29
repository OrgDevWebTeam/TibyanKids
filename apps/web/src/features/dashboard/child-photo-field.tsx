import { Button, CircleAlertIcon } from "@tibyan/ui";
import { type ChangeEvent, useId, useRef, useState } from "react";
import { UserIcon } from "./dashboard-icons";

// The design's "Photo upload" row (Figma "Parent Dashboard": Add Child, and Child Profile while
// editing): only the parent adds or changes the child's photo. The API cannot take a photo yet, so
// the chosen photo is only shown here and is never sent.
//
// The preview is drawn on a canvas from the decoded picture, never given to the page as an address
// (CodeQL "DOM text reinterpreted as HTML"), so a file can only ever show as pixels. A file that
// does not decode as a picture gets the wrong-file message, whatever its name says.

export type ChildPhotoText = {
  title: string;
  /** Under the title before a photo is chosen, and after. */
  empty: string;
  added: string;
  upload: string;
  change: string;
  wrongFile: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png"];
/** The 48px avatar, drawn at twice its size so it stays sharp on dense screens. */
const PREVIEW_SIZE = 96;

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

export function ChildPhotoField({ text }: { text: ChildPhotoText }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [wrongFile, setWrongFile] = useState(false);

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
    setHasPhoto(true);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-on-secondary">
        {/* Always there, so the picture can be drawn on it; shown once there is one. */}
        <canvas
          ref={canvas}
          width={PREVIEW_SIZE}
          height={PREVIEW_SIZE}
          aria-hidden="true"
          className={hasPhoto ? "size-full" : "hidden"}
        />
        {!hasPhoto && <UserIcon className="size-5" />}
      </span>
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <p className="leading-6 font-bold text-ink">{text.title}</p>
        <p id={`${id}-help`} className="text-caption text-ink-muted">
          {hasPhoto ? text.added : text.empty}
        </p>
        <div role="alert">
          {wrongFile && (
            <p className="flex items-start gap-1.5 text-caption font-medium text-danger">
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{text.wrongFile}</span>
            </p>
          )}
        </div>
      </div>
      <Button
        variant="secondary"
        aria-describedby={`${id}-help`}
        onClick={() => input.current?.click()}
      >
        {hasPhoto ? text.change : text.upload}
      </Button>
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
