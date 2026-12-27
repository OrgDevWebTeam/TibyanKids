import { type DragEvent, useState } from "react";

/**
 * What an element needs to take a dragged item, while `drop` is set. The innermost area takes it, so a
 * level inside a planet comes before the planet. Every drop also has a way in the item's ⋯ menu.
 */
export function useDropArea(drop: (() => void) | undefined) {
  const [over, setOver] = useState(false);
  return {
    over: Boolean(drop) && over,
    area: {
      onDragOver: (event: DragEvent) => {
        if (!drop) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event: DragEvent) => {
        if (!drop) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        drop();
      },
    },
  };
}
