import { describe, expect, it } from "vitest";
import { type TeacherProfile } from "@/lib/api/teacher-profile";
import {
  checkAbout,
  checkTeaching,
  needsOnboarding,
  onboardingDraft,
  onboardingFields,
} from "./onboarding";

const EMPTY: TeacherProfile = {
  id: "64b000000000000000000001",
  name: "Mariam Saleh",
  nationality: null,
  yearsOfExperience: null,
  subjects: [],
  experiences: [],
  qualifications: [],
  hasPhoto: false,
  updatedAt: null,
};

describe("teacher onboarding", () => {
  it("sets up a teacher who has never saved a profile", () => {
    expect(needsOnboarding(EMPTY)).toBe(true);
    expect(needsOnboarding({ ...EMPTY, updatedAt: "2026-12-17T10:00:00.000Z" })).toBe(false);
  });

  it("starts from the account's name", () => {
    expect(onboardingDraft(EMPTY)).toEqual({
      name: "Mariam Saleh",
      nationality: "",
      subjects: [],
      years: "",
    });
    expect(onboardingDraft({ ...EMPTY, name: null }).name).toBe("");
  });

  it("needs a name on step 1", () => {
    const draft = onboardingDraft(EMPTY);
    expect(checkAbout(draft)).toEqual({});
    expect(checkAbout({ ...draft, name: "  " })).toEqual({ name: "required" });
  });

  it("needs a subject and whole years on step 2", () => {
    const draft = onboardingDraft(EMPTY);
    expect(checkTeaching(draft)).toEqual({ subjects: "required" });
    expect(checkTeaching({ ...draft, subjects: ["quran"] })).toEqual({});
    expect(checkTeaching({ ...draft, subjects: ["quran"], years: "8" })).toEqual({});
    expect(checkTeaching({ ...draft, subjects: ["arabic"], years: "2.5" })).toEqual({
      yearsOfExperience: "wholeYears",
    });
    expect(checkTeaching({ ...draft, subjects: ["arabic"], years: "61" })).toEqual({
      yearsOfExperience: "wholeYears",
    });
  });

  it("saves the whole profile, keeping the teacher's lists", () => {
    const experience = {
      title: "Quran teacher",
      organization: "Al-Noor Centre",
      location: "",
      from: "2020-01",
      to: null,
      current: true,
      taught: "",
    };
    const profile = { ...EMPTY, experiences: [experience] };
    const fields = onboardingFields(profile, {
      name: " Mariam Saleh ",
      nationality: "JO",
      subjects: ["arabic", "quran"],
      years: "8",
    });
    expect(fields).toEqual({
      name: "Mariam Saleh",
      nationality: "JO",
      yearsOfExperience: 8,
      subjects: ["arabic", "quran"],
      experiences: [experience],
      qualifications: [],
    });
    expect(onboardingFields(EMPTY, onboardingDraft(EMPTY))).toMatchObject({
      nationality: null,
      yearsOfExperience: null,
    });
  });
});
