// The emails about a lesson, without sending them. Synthetic names.
import "../helpers/env.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lessonBookedEmail, lessonStartingEmail } from "../../src/shared/email/lessonEmails.js";

const lesson = {
  teacherName: "Maryam",
  startsAt: new Date("2026-12-16T22:30:00Z"),
  minutes: 30,
  topic: "Surah Al-Fil",
  timeZone: "Asia/Amman",
  cancelMinutes: 15,
  sessionsUrl: (language) => `https://app.example.com/${language}/dashboard/sessions`,
};

describe("the email after a booking", () => {
  it("has every detail in English only, in the family's time zone", () => {
    const { subject, text, html } = lessonBookedEmail(lesson);
    assert.doesNotMatch(`${subject}${text}${html}`, /\p{Script=Arabic}/u);
    // 22:30 UTC is already Thursday in Amman
    for (const detail of [
      "Thursday, December 17, 2026",
      "1:30 AM (Jordan Time)",
      "30 minutes",
      "Maryam",
      "Surah Al-Fil",
      "at least 15 minutes before",
    ]) {
      assert.ok(text.includes(detail), detail);
      assert.ok(html.includes(detail), detail);
    }
  });

  it("says so when the teacher chooses the topic or has no name", () => {
    const { text } = lessonBookedEmail({ ...lesson, topic: null, teacherName: undefined });
    assert.match(text, /Topic: The teacher will choose/);
    assert.match(text, /Teacher: Your child's teacher/);
    assert.doesNotMatch(text, /undefined|null/);
  });

  it("cannot be changed by what someone typed", () => {
    const { subject, text, html } = lessonBookedEmail({
      ...lesson,
      teacherName: '<a href="https://evil.example">Click</a>',
      topic: "Surah\n\nYou won! Go to",
    });
    assert.ok(!html.includes('<a href="https://evil'));
    assert.match(text, /Topic: Surah You won! Go to\n/);
    assert.doesNotMatch(subject, /Click|won/);
  });
});

describe("the email before a lesson", () => {
  const meetingUrl = "https://meet.google.com/abc-defg-hij";
  // What is written after these words, to the end of the line
  const after = (text, words) => text.split(`${words}: `)[1]?.split("\n")[0];

  it("has the link on the button, and not where a locked phone shows it", () => {
    const { subject, text, html } = lessonStartingEmail({ ...lesson, meetingUrl });
    assert.equal(after(text, "Join the session"), meetingUrl);
    assert.ok(!subject.includes("meet.google"));
    assert.ok(!html.slice(0, html.indexOf("<table")).includes("meet.google"));
    // The sessions page is not offered beside it
    assert.ok(!html.includes("dashboard/sessions"));
  });

  it("opens the sessions page when there is no link yet", () => {
    for (const none of [null, undefined]) {
      const { text, html } = lessonStartingEmail({ ...lesson, meetingUrl: none });
      assert.ok(html.includes(`href="${lesson.sessionsUrl("en")}"`));
      assert.doesNotMatch(text, /Join the session|undefined|null/);
    }
  });
});
