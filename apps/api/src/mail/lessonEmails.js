// The emails about a lesson, to the parent. Both languages in one email, like the codes.
// The child's name is left out: the provider does not need it, and the parent knows who it is for.
import { button, details, heading, page, paragraph, section } from "./layout.js";
import { dayText, minutesText, timeText } from "./words.js";

const LABELS = {
  ar: {
    teacher: "المعلّم",
    day: "اليوم",
    time: "الوقت",
    length: "المدة",
    topic: "الموضوع",
    noTeacher: "معلّم طفلك",
    noTopic: "يختاره المعلّم",
  },
  en: {
    teacher: "Teacher",
    day: "Day",
    time: "Time",
    length: "Length",
    topic: "Topic",
    noTeacher: "Your child's teacher",
    noTopic: "The teacher will choose",
  },
};

// Typed text goes on one line, so it cannot look like more lines of the email
const oneLine = (text) => text?.replace(/\s+/g, " ").trim();

/** The lesson's details as rows. Times are in `timeZone`, the family's. */
function lessonRows(language, { teacherName, startsAt, minutes, topic, timeZone }) {
  const labels = LABELS[language];
  return [
    [labels.teacher, oneLine(teacherName) || labels.noTeacher],
    [labels.day, dayText(language, startsAt, timeZone)],
    [labels.time, timeText(language, startsAt, timeZone)],
    [labels.length, minutesText(language, minutes)],
    [labels.topic, oneLine(topic) || labels.noTopic],
  ];
}

/**
 * One email in both languages. `parts` has, for "ar" and "en": the title, the line under it, the
 * lines after the details, and the button's text and address.
 */
function lessonEmail({ lesson, preview, parts }) {
  const languages = ["ar", "en"].map((language) => {
    const { title, intro, after, open, url } = parts[language];
    const rows = lessonRows(language, lesson);
    return {
      html: section(
        language,
        heading(title) +
          paragraph(intro) +
          details(rows) +
          after.map(paragraph).join("") +
          button(open, url),
      ),
      text: [
        title,
        intro,
        "",
        ...rows.map(([label, value]) => `${label}: ${value}`),
        "",
        ...after,
        `${open}: ${url}`,
      ].join("\n"),
    };
  });

  const subject = `${parts.ar.title} · ${parts.en.title}`;
  return {
    subject,
    html: page({ title: subject, preview, sections: languages.map((part) => part.html) }),
    text: `${languages.map((part) => part.text).join("\n\n----------\n\n")}\n`,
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
    preview: "تفاصيل جلستك في تبيان كيدز · Your Tibyan Kids session details",
    parts: {
      ar: {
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
        title: "Session booked",
        intro: "You booked a weekly session for your child. Here are the details of the first one:",
        after: [
          "The session repeats every week at the same time.",
          `You can cancel any session anytime until ${minutesText("en", cancelMinutes)} before it starts.`,
        ],
        open: "See your sessions",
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
    preview: "جلسة طفلك في تبيان كيدز · Your child's Tibyan Kids session",
    parts: {
      ar: {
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
        title: "Your child's session starts soon",
        intro: "Here are the details of the session:",
        after: [
          meetingUrl
            ? "This link is for your child only. Do not send it to anyone."
            : "The teacher has not added the link yet. You will find it on your sessions page once they do.",
        ],
        open: meetingUrl ? "Join the session" : "See your sessions",
        url: meetingUrl ?? sessionsUrl("en"),
      },
    },
  });
