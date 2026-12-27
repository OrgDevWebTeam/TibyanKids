import { describe, expect, it } from "vitest";
import { type FamilyTeacher } from "@/shared/utils/family-sessions";
import { type FreeSlot, type Weekday } from "@/shared/api/sessions-api";
import {
  filterTeachers,
  isFiltering,
  nationalitiesOf,
  NO_FILTER,
  partsOfDay,
  slotToBook,
  subjectToBook,
  timesOfAny,
} from "./teacher-filter";

// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));
const FRIDAY = { year: 2026, month: 12, day: 4 };
const SATURDAY = { year: 2026, month: 12, day: 5 };

/** Free times on a December day, in Amman. */
const slots = (weekday: Weekday, day: number, ...starts: string[]): FreeSlot[] =>
  starts.map((start) => {
    const date = `2026-12-${String(day).padStart(2, "0")}`;
    return { weekday, start, date, startsAt: new Date(`${date}T${start}:00+03:00`).toISOString() };
  });

const teacher = (id: string, overrides: Partial<FamilyTeacher> = {}): FamilyTeacher => ({
  id,
  name: `Teacher ${id}`,
  timeZone: "Asia/Amman",
  familyTimeZone: "Asia/Amman",
  freeSlots: slots(5, 4, "16:00", "16:30"),
  busySlots: [],
  childSlots: {},
  childBusy: {},
  nationality: null,
  yearsOfExperience: null,
  subjects: [],
  childIds: ["c1"],
  ...overrides,
});

const both = teacher("both", { nationality: "JO", subjects: ["arabic", "quran"] });
const quran = teacher("quran", {
  nationality: "EG",
  subjects: ["quran"],
  freeSlots: slots(5, 4, "16:30", "17:00", "17:30"),
});
const unsaid = teacher("unsaid", { freeSlots: slots(6, 5, "09:00", "09:30") });
const ALL = [both, quran, unsaid];

const ids = (filter: Partial<typeof NO_FILTER>) =>
  filterTeachers(ALL, { ...NO_FILTER, ...filter }, NOW).map(({ id }) => id);

describe("filterTeachers", () => {
  it("leaves everyone without a filter", () => {
    expect(ids({})).toEqual(["both", "quran", "unsaid"]);
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(isFiltering({ ...NO_FILTER, start: 0 })).toBe(true);
  });

  it("filters by subject, nationality and teacher, together", () => {
    expect(ids({ subject: "quran" })).toEqual(["both", "quran"]);
    expect(ids({ subject: "arabic" })).toEqual(["both"]);
    expect(ids({ nationality: "EG" })).toEqual(["quran"]);
    expect(ids({ teacherId: "unsaid" })).toEqual(["unsaid"]);
    expect(ids({ subject: "arabic", nationality: "EG" })).toEqual([]);
  });

  it("filters by the day, and by the time when there is one", () => {
    expect(ids({ day: FRIDAY })).toEqual(["both", "quran"]);
    expect(ids({ day: FRIDAY, start: 16 * 60 })).toEqual(["both"]);
    expect(ids({ day: FRIDAY, start: 16 * 60 + 30 })).toEqual(["both", "quran"]);
    expect(ids({ day: SATURDAY })).toEqual(["unsaid"]);
  });

  it("leaves out a teacher whose time is taken", () => {
    const busy = { ...both, freeSlots: slots(5, 4, "16:30") };
    const filter = { ...NO_FILTER, day: FRIDAY, start: 16 * 60 };
    expect(filterTeachers([busy], filter, NOW)).toEqual([]);
  });
});

describe("slotToBook", () => {
  it("is the filter's time, the first of its day, or the soonest", () => {
    expect(slotToBook(quran, { day: FRIDAY, start: 17 * 60 }, NOW)?.start).toBe(17 * 60);
    expect(slotToBook(quran, { day: FRIDAY, start: null }, NOW)?.start).toBe(16 * 60 + 30);
    expect(slotToBook(unsaid, NO_FILTER, NOW)).toEqual({
      day: SATURDAY,
      start: 9 * 60,
      at: Date.UTC(2026, 11, 5, 6),
      slot: { weekday: 6, start: "09:00" },
    });
    expect(slotToBook(unsaid, { day: FRIDAY, start: null }, NOW)).toBeUndefined();
  });
});

describe("the options", () => {
  it("has each time once, earliest first, in the parts of the day", () => {
    const times = timesOfAny(ALL, FRIDAY, NOW);
    expect(times).toEqual([960, 990, 1020, 1050]);
    expect(partsOfDay([540, 720, ...times])).toEqual({
      morning: [540],
      afternoon: [720, 960, 990],
      evening: [1020, 1050],
    });
  });

  it("has each nationality once", () => {
    expect(nationalitiesOf([...ALL, teacher("other", { nationality: "JO" })])).toEqual([
      "JO",
      "EG",
    ]);
  });
});

describe("subjectToBook", () => {
  it("takes the filter's subject, else the only one, else leaves it to the teacher", () => {
    expect(subjectToBook(both, "arabic")).toBe("arabic");
    expect(subjectToBook(quran, "arabic")).toBe("quran");
    expect(subjectToBook(quran, null)).toBe("quran");
    expect(subjectToBook(both, null)).toBeNull();
    expect(subjectToBook(unsaid, "quran")).toBeNull();
  });
});
