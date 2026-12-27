import { z } from "zod";

export const growthQuerySchema = z
  .object({
    period: z.enum(["week", "month", "year"]).default("week"),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .strict()
  .refine((data) => Boolean(data.from) === Boolean(data.to), {
    message: "Both from and to must be provided together",
    path: ["to"],
  })
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: "From must be before or equal to to",
    path: ["to"],
  })
  .refine(
    (data) => {
      if (!data.from || !data.to) return true;

      const duration = new Date(data.to).getTime() - new Date(data.from).getTime();

      return duration <= 365 * 24 * 60 * 60 * 1000;
    },
    {
      message: "Date range must not exceed 366 calendar days",
      path: ["to"],
    },
  );
