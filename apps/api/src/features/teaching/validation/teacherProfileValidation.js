import { z } from "zod";
import { HONORIFICS, PROFILE_LIMITS, SUBJECTS } from "../models/TeacherProfile.js";
import { AGE_BANDS, USER_NAME_MAX_LENGTH } from "../../../shared/constants.js";
import { countryCode, oneOf, text, whole } from "../../../shared/validationHelpers.js";
import { limited, filled } from "./teacherValidation.js";

// A month, "YYYY-MM"
const month = (label) =>
  text(label).regex(/^\d{4}-(0[1-9]|1[0-2])$/, `${label} must look like 2020-09`);

// Arabic and/or Quran, each once
const subjects = (label) =>
  z
    .array(oneOf(label, SUBJECTS))
    .refine((list) => new Set(list).size === list.length, "Each subject only once");

// PUT /teacher/profile: the whole profile. A field left out is saved empty (except the name, which
// is required), so the profile is always exactly what the teacher's screen sent.
export const teacherProfileSchema = z
  .object({
    name: filled("Name", USER_NAME_MAX_LENGTH),
    honorific: oneOf("Title", HONORIFICS).nullable().default(null),
    nationality: countryCode("Nationality").nullable().default(null),
    city: limited("City", PROFILE_LIMITS.itemText).default(""),
    country: countryCode("Country").nullable().default(null),
    background: limited("Background", PROFILE_LIMITS.background).default(""),
    ageBands: z
      .array(oneOf("Age band", AGE_BANDS))
      .refine((list) => new Set(list).size === list.length, "Each age band only once")
      .default([]),
    teaches: z
      .object({
        quran: limited("What you teach", PROFILE_LIMITS.teaches).default(""),
        arabic: limited("What you teach", PROFILE_LIMITS.teaches).default(""),
      })
      .strict()
      .default({ quran: "", arabic: "" }),
    yearsOfExperience: whole("Years of experience", 0, PROFILE_LIMITS.maxYearsOfExperience)
      .nullable()
      .default(null),
    subjects: subjects("Subject").default([]),
    experiences: z
      .array(
        z
          .object({
            title: filled("Title", PROFILE_LIMITS.itemText),
            organization: filled("School or organisation", PROFILE_LIMITS.itemText),
            location: limited("Location", PROFILE_LIMITS.itemText).default(""),
            from: month("From"),
            to: month("To").nullable().default(null),
            current: z.boolean().default(false),
            taught: limited("What you taught", PROFILE_LIMITS.taught).default(""),
          })
          .strict()
          .refine(
            (item) => (item.current ? item.to === null : item.to !== null && item.to >= item.from),
            "An experience ends after it starts, or is marked as current",
          ),
      )
      .max(PROFILE_LIMITS.experiences, `At most ${PROFILE_LIMITS.experiences} experiences`)
      .default([]),
    qualifications: z
      .array(
        z
          .object({
            name: filled("Certificate", PROFILE_LIMITS.itemText),
            institution: filled("Institution", PROFILE_LIMITS.itemText),
            year: whole("Year", PROFILE_LIMITS.earliestYear, 9999).refine(
              (year) => year <= new Date().getUTCFullYear(),
              "Year cannot be in the future",
            ),
          })
          .strict(),
      )
      .max(PROFILE_LIMITS.qualifications, `At most ${PROFILE_LIMITS.qualifications} qualifications`)
      .default([]),
  })
  .strict();
