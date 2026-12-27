// The emails about a lesson, to the parent and to the teacher. In MAIL_LANGUAGES, like the codes.
// The child's name is left out: the provider does not need it, and the parent knows who it is for.
import {
  badge,
  button,
  details,
  greeting,
  heading,
  inMail,
  inText,
  MAIL_LANGUAGES,
  page,
  paragraph,
  section,
  signOff,
} from "./layout.js";
import { LESSON_NOTICES } from "./lessonNoticeWords.js";
import { dayText, minutesText, timeText, weeklyText } from "./words.js";

const LABELS = {
  ar: {
    teacher: "المعلّم",
    day: "اليوم",
    time: "الوقت",
    length: "المدة",
    topic: "الموضوع",
    noTeacher: "معلّم طفلك",
    noTopic: "يختاره المعلّم",
    notSet: "لم يُحدّد بعد",
    kind: "النوع",
    single: "جلسة فردية",
    group: "جلسة جماعية",
  },
  en: {
    teacher: "Teacher",
    day: "Day",
    time: "Time",
    length: "Length",
    topic: "Topic",
    noTeacher: "Your child's teacher",
    noTopic: "The teacher will choose",
    notSet: "Not set yet",
    kind: "Type",
    single: "One-to-one session",
    group: "Group session",
  },
};

// Typed text goes on one line, so it cannot look like more lines of the email
const oneLine = (text) => text?.replace(/\s+/g, " ").trim();

/**
 * The lesson's details as rows. Times are in `timeZone`, the reader's. `weekly` is for the weekly
 * lesson as a whole, without one date. A teacher does not need their own name.
 */
function lessonRows(language, lesson) {
  const { teacherName, startsAt, minutes, topic, timeZone, weekly, group, forTeacher } = lesson;
  const labels = LABELS[language];
  return [
    ...(forTeacher ? [] : [[labels.teacher, oneLine(teacherName) || labels.noTeacher]]),
    ...(group === undefined ? [] : [[labels.kind, group ? labels.group : labels.single]]),
    [labels.day, (weekly ? weeklyText : dayText)(language, startsAt, timeZone)],
    [labels.time, timeText(language, startsAt, timeZone)],
    [labels.length, minutesText(language, minutes)],
    [labels.topic, oneLine(topic) || (forTeacher ? labels.notSet : labels.noTopic)],
  ];
}

/**
 * One email in MAIL_LANGUAGES. `parts` has, for "ar" and "en": the title, the line under it, the
 * lines after the details, the label above the title, and the button's text and address.
 */
function lessonEmail({ lesson, preview, tone, parts }) {
  const languages = MAIL_LANGUAGES.map((language) => {
    const { label, title, intro, after, open, url } = parts[language];
    const rows = lessonRows(language, lesson);
    return {
      html: section(
        language,
        badge(label, tone) +
          heading(title) +
          paragraph(greeting(language, lesson.forTeacher ? "teacher" : "parent")) +
          paragraph(intro) +
          details(rows) +
          after.map(paragraph).join("") +
          button(open, url) +
          signOff(language),
      ),
      text: [
        title,
        "",
        greeting(language, lesson.forTeacher ? "teacher" : "parent"),
        "",
        intro,
        "",
        ...rows.map(([label, value]) => `${label}: ${value}`),
        "",
        ...after.flatMap((line) => [line, ""]),
        `${open}: ${url}`,
      ].join("\n"),
    };
  });

  const subject = inMail({ ar: parts.ar.title, en: parts.en.title });
  return {
    subject,
    html: page({ title: subject, preview, sections: languages.map((part) => part.html) }),
    text: inText((language) => languages[MAIL_LANGUAGES.indexOf(language)].text),
  };
}

/**
 * After a booking.
 * @param lesson `startsAt` is the first lesson
 * @param sessionsUrl the parent's sessions page for a language
 */
export const lessonBookedEmail = ({ cancelMinutes, sessionsUrl, ...lesson }) =>
  lessonEmail({
    lesson,
    preview: inMail({ ar: "تفاصيل جلستك في تبيان كيدز", en: "Your Tibyan Kids session details" }),
    tone: "success",
    parts: {
      ar: {
        label: "مؤكدة",
        title: "تم حجز الجلسة",
        intro: "حجزت جلسة أسبوعية لطفلك. هذه تفاصيل الجلسة الأولى:",
        after: [
          "تتكرر الجلسة كل أسبوع في الموعد نفسه.",
          `يمكنك إلغاء أي جلسة في أي وقت حتى ${minutesText("ar", cancelMinutes)} قبل موعدها.`,
        ],
        open: "عرض الجلسات",
        url: sessionsUrl("ar"),
      },
      en: {
        label: "Confirmed",
        title: "Your session is confirmed",
        intro:
          "The teacher has accepted your request, and your child's weekly session is confirmed. The details of the first session are below.",
        after: [
          "The session repeats every week at the same time, within the number of sessions your plan includes.",
          `If you need to cancel, please do so at least ${minutesText("en", cancelMinutes)} before the session starts. After that, it can no longer be cancelled online.`,
        ],
        open: "View sessions",
        url: sessionsUrl("en"),
      },
    },
  });

/**
 * Shortly before a lesson or a group session, with its Google Meet link. Without a link yet, the
 * button opens the parent's sessions, where Join works once the teacher has added it.
 */
export const lessonStartingEmail = ({ meetingUrl, sessionsUrl, ...lesson }) =>
  lessonEmail({
    lesson,
    // A locked phone can show this line, so the link is not in it
    preview: inMail({ ar: "جلسة طفلك في تبيان كيدز", en: "Your child's Tibyan Kids session" }),
    tone: "soon",
    parts: {
      ar: {
        label: "تذكير",
        title: "جلسة طفلك تبدأ قريبًا",
        intro: "هذه تفاصيل الجلسة:",
        after: [
          meetingUrl
            ? "هذا الرابط لطفلك فقط. لا ترسله إلى أحد."
            : "لم يضف المعلّم رابط الجلسة بعد. ستجده في صفحة الجلسات عندما يضيفه.",
        ],
        open: meetingUrl ? "انضم إلى الجلسة" : "عرض الجلسات",
        url: meetingUrl ?? sessionsUrl("ar"),
      },
      en: {
        label: "Reminder",
        title: "Your child's session starts soon",
        intro:
          "This is a reminder that your child's session is about to begin. The details are below.",
        after: [
          meetingUrl
            ? "This link is for your child only. Please do not share it."
            : "The teacher has not added the meeting link yet. It will appear on your sessions page as soon as it is available.",
        ],
        open: meetingUrl ? "Join the session" : "View sessions",
        url: meetingUrl ?? sessionsUrl("en"),
      },
    },
  });

/**
 * Any other news about a lesson or a group session, to the parent or the teacher.
 * @param audience "parent" or "teacher"
 * @param kind a key of LESSON_NOTICES[audience]
 * @param by who cancelled, for the reader: "you", "teacher", "parent" or "team"
 * @param lesson `weekly`: the weekly lesson as a whole; `group`: a group session
 * @param url the page the button opens, for a language
 */
export function lessonNoticeEmail({ audience, kind, by, hasLink, url, ...lesson }) {
  const { tone, ar, en } = LESSON_NOTICES[audience][kind];
  const about = { by, hasLink, weekly: Boolean(lesson.weekly), group: Boolean(lesson.group) };
  const part = (language, words) => ({
    label: words.label,
    title: words.title,
    intro: typeof words.intro === "function" ? words.intro(about) : words.intro,
    after: [words.after?.(about)].filter(Boolean),
    open: words.open,
    url: url(language),
  });
  return lessonEmail({
    lesson: { ...lesson, forTeacher: audience === "teacher" },
    preview: inMail({ ar: "جلستك في تبيان كيدز", en: "Your Tibyan Kids session" }),
    tone,
    parts: { ar: part("ar", ar), en: part("en", en) },
  });
}
