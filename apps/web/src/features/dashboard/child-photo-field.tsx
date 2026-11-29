import { Button, CircleAlertIcon } from "@tibyan/ui";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { UserIcon } from "./dashboard-icons";

// The design's "Photo upload" row (Figma "Parent Dashboard": Add Child, and Child Profile while
// editing): only the parent adds or changes the child's photo. The API cannot take a photo yet, so
// the chosen photo is only shown here and is never sent.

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

export function ChildPhotoField({ text }: { text: ChildPhotoText }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string>();
  const [wrongFile, setWrongFile] = useState(false);

  // The preview's address is freed when it is replaced or the form closes.
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo) : undefined), [photo]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared, so picking the same file again still counts.
    event.target.value = "";
    if (!file) return;
    const fits = TYPES.includes(file.type) && file.size <= MAX_BYTES;
    setWrongFile(!fits);
    if (fits) setPhoto(URL.createObjectURL(file));
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-on-secondary">
        {photo ? (
          <img src={photo} alt="" className="size-full object-cover" />
        ) : (
          <UserIcon className="size-5" />
        )}
      </span>
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <p className="leading-6 font-bold text-ink">{text.title}</p>
        <p id={`${id}-help`} className="text-caption text-ink-muted">
          {photo ? text.added : text.empty}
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
        {photo ? text.change : text.upload}
      </Button>
      <input ref={input} type="file" accept="image/jpeg,image/png" hidden onChange={choose} />
    </div>
  );
}
