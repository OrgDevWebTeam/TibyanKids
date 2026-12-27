import { CircleAlertIcon } from "@tibyan/ui";
import { type ChangeEvent, useId, useRef, useState } from "react";
import { PencilIcon, PlusIcon } from "@/shared/components/dashboard-icons";

// The design's "Photo upload" (Figma "Parent Dashboard": Add Child, and Change photo on Child
// Profile): a 64px round slot, dashed with a plus while empty; with a photo, a selected border and
// an edit badge. Only the parent adds or changes the child's photo. Beside the slot, "or" and the
// ready-made avatars (64px, a 3px selected border), five to a row; without the family's consent
// there is no slot, only the avatars ("Consent rejected · avatars only"). A photo and an avatar
// replace each other. The page that shows the field saves the choice.
//
// The preview is drawn on a canvas from the decoded picture, never given to the page as an address
// (CodeQL "DOM text reinterpreted as HTML"), so a file can only ever show as pixels. A file that
// does not decode as a picture gets the wrong-file message, whatever its name says.

export type ChildPhotoText = {
  heading: string;
  optional: string;
  /** Under the heading: on Change photo before a photo is chosen, and after. */
  empty: string;
  added: string;
  /** On Add Child, before a photo is chosen; an avatar may be. */
  pickAny: string;
  /** On Change photo, with an avatar chosen. */
  avatarChosen: string;
  /** Without the family's consent. */
  avatarsOnly: string;
  or: string;
  upload: string;
  change: string;
  wrongFile: string;
};

/** A ready-made avatar to offer: its drawing and what a screen reader says for it. */
export type AvatarChoice<Id extends string = string> = { id: Id; image: string; label: string };

/** Five to a row, as in the design: girls, then boys, when both are offered. */
const PER_ROW = 5;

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

type ChildPhotoFieldProps<Id extends string> = {
  text: ChildPhotoText;
  /** Add Child, or Change photo on the child's profile: the line under the heading differs, and
   * only Add Child says the photo is optional. */
  mode: "add" | "change";
  /** The photo the child has now, as an address only this page knows. */
  photo?: string;
  /** False without the family's consent: avatars only. */
  canUpload?: boolean;
  /** A picture the parent chose; not called for a file the field does not take. */
  onChoose: (photo: File) => void;
  /** The avatars to offer, in order. */
  avatars: readonly AvatarChoice<Id>[];
  /** The avatar chosen now; a photo shows in the slot only while there is none. */
  avatar: Id | null;
  onAvatar: (avatar: Id) => void;
};

export function ChildPhotoField<Id extends string>({
  text,
  mode,
  photo,
  canUpload = true,
  onChoose,
  avatars,
  avatar,
  onAvatar,
}: ChildPhotoFieldProps<Id>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [chosen, setChosen] = useState(false);
  const [wrongFile, setWrongFile] = useState(false);
  const showChosen = chosen && !avatar;
  const hasPhoto = !avatar && (chosen || photo !== undefined);
  // On Add Child the line stays the same once a photo or an avatar is chosen, as in its frames.
  const help = !canUpload
    ? text.avatarsOnly
    : mode === "add"
      ? text.pickAny
      : showChosen
        ? text.added
        : avatar
          ? text.avatarChosen
          : text.empty;
  const rows = [avatars.slice(0, PER_ROW), avatars.slice(PER_ROW)].filter((row) => row.length);
  // Add Child on phones: 40px circles and no "or" (its Mobile frames); 64px everywhere else.
  const size = mode === "add" ? "size-10 lg:size-16" : "size-16";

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

  const slot = (
    <button
      type="button"
      aria-label={hasPhoto ? text.change : text.upload}
      aria-describedby={`${id}-help`}
      onClick={() => input.current?.click()}
      className={[
        `relative grid ${size} shrink-0 place-items-center rounded-full`,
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
        className={showChosen ? "size-full rounded-full" : "hidden"}
      />
      {!chosen && hasPhoto && (
        <img src={photo} alt="" className="size-full rounded-full object-cover" />
      )}
      {hasPhoto ? <PhotoEditBadge /> : <PlusIcon className="size-6" />}
    </button>
  );

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span id={`${id}-label`} className="leading-6 font-bold text-ink">
            {text.heading}
          </span>
          {/* Only on Add Child: the Change photo pop-up has its x there. */}
          {mode === "add" && (
            <span className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {text.optional}
            </span>
          )}
        </div>
        <p
          id={`${id}-help`}
          className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6"
        >
          {help}
        </p>
      </div>
      {/* Options: the slot, "or" and the first row of avatars; the other avatars under them. */}
      <div className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-3">
            {index === 0 && canUpload && (
              <>
                {slot}
                <span
                  className={`text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6 ${mode === "add" ? "max-lg:hidden" : ""}`}
                >
                  {text.or}
                </span>
              </>
            )}
            {row.map((option) => (
              <AvatarOption
                key={option.id}
                option={option}
                name={`${id}-avatar`}
                size={size}
                checked={avatar === option.id}
                describedBy={`${id}-help`}
                onChoose={() => {
                  setWrongFile(false);
                  onAvatar(option.id);
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div role="alert" className="empty:hidden">
        {wrongFile && (
          <p className="flex items-start gap-1.5 text-caption font-medium text-danger">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{text.wrongFile}</span>
          </p>
        )}
      </div>
      {canUpload && (
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          hidden
          onChange={(event) => void choose(event)}
        />
      )}
    </div>
  );
}

type AvatarOptionProps = {
  option: AvatarChoice;
  name: string;
  /** The circle's size classes. */
  size: string;
  checked: boolean;
  describedBy: string;
  onChoose: () => void;
};

/**
 * PD/Avatar option, 64px (40px on Add Child on phones): the drawing on the sunken fill; chosen, a
 * 3px border/selected ring drawn over its edge, as Figma draws a frame's stroke. A radio button, so
 * the arrow keys move between them; it covers the whole circle, unseen, so a tap anywhere on the
 * drawing chooses it.
 */
function AvatarOption({ option, name, size, checked, describedBy, onChoose }: AvatarOptionProps) {
  return (
    <label
      className={[
        `group relative ${size} shrink-0 cursor-pointer overflow-hidden rounded-full bg-surface-muted`,
        "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
      ].join(" ")}
    >
      <img src={option.image} alt="" className="size-full" />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full border-3 border-primary opacity-0 group-has-checked:opacity-100"
      />
      <input
        type="radio"
        name={name}
        value={option.id}
        checked={checked}
        aria-label={option.label}
        aria-describedby={describedBy}
        onChange={onChoose}
        className="absolute inset-0 cursor-pointer appearance-none rounded-full focus-visible:outline-none"
      />
    </label>
  );
}
