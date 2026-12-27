import { type DragEvent, useState } from "react";

/** What an element needs to take a dragged item. */
export function useDropArea(drop: (() => void) | undefined) {
  // The innermost area takes it; every drop also has a way in the item's menu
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
