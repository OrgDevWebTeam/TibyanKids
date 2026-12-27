import { z } from "zod";

/** A list of at least one item, each once, in order. */
const orderOf = (item) =>
  z
    .object({
      items: z
        .array(z.string().regex(item))
        .min(1)
        .max(2000)
        .refine((items) => new Set(items).size === items.length, "Each item only once"),
    })
    .strict();

// PUT /content/planets/:planet/order: surah numbers or content ids
export const planetOrderSchema = orderOf(/^(\d{1,3}|[0-9a-f]{24})$/);

// PUT /content/arabic-levels/:level/order: the codes of the level's letters, words or sentences
export const arabicOrderSchema = orderOf(/^[LWS]-[A-Z0-9-]{1,40}$/);
