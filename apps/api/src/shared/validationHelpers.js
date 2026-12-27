import { z } from "zod";
import { isTimeZone } from "./days.js";

/** A required text. */
export const text = (label) =>
  z.string({
    error: (issue) =>
      issue.input === undefined ? `${label} is required` : `${label} must be text`,
  });

/** A database id. */
export const objectId = (label) => text(label).regex(/^[0-9a-fA-F]{24}$/, `${label} is not valid`);

/** One of these values. */
export const oneOf = (label, values) =>
  z.enum(values, { error: `${label} must be one of: ${values.join(", ")}` });

/** A whole number between two others. */
export const whole = (label, min, max) =>
  z
    .number({
      error: (issue) =>
        issue.input === undefined ? `${label} is required` : `${label} must be a number`,
    })
    .int(`${label} must be a whole number`)
    .min(min, `${label} must be between ${min} and ${max}`)
    .max(max, `${label} must be between ${min} and ${max}`);

/** A time zone's name, such as Asia/Amman; an offset does not know when the clocks change. */
export const timeZoneName = (label) =>
  text(label)
    .max(64, `${label} must be at most 64 characters`)
    .refine(
      (value) => (value === "UTC" || /^[A-Za-z_]+\//.test(value)) && isTimeZone(value),
      `${label} must be a time zone name, for example Asia/Amman`,
    );

/** A country's two letters; small ones are made capitals. */
export const countryCode = (label) =>
  text(label)
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, `${label} must be a two-letter country code, for example JO`);
