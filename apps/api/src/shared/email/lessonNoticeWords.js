// What the emails about a lesson or a group session say, for each reader and each thing that can
// happen (lessonEmails.js, lessonNoticeEmail). The label above the title, the title, the line under
// it, and sometimes a line after the details. None names the child.

const CANCELLED_BY = {
  ar: {
    you: "ألغيت هذه الجلسة.",
    teacher: "ألغى المعلّم هذه الجلسة.",
    parent: "ألغى ولي الأمر هذه الجلسة.",
    team: "ألغى فريق تبيان كيدز هذه الجلسة.",
  },
  en: {
    you: "We confirm that you have cancelled the session below.",
    teacher: "We are sorry to let you know that the teacher has cancelled the session below.",
    parent: "The parent has cancelled the session below.",
    team: "The Tibyan Kids team has cancelled the session below.",
  },
};

// After one date of a weekly session, the others stay. A group session happens once.
const afterCancel = {
  ar: ({ weekly, group }) => {
    if (group) return undefined;
    return weekly
      ? "انتهت الجلسة الأسبوعية، ولن تكون هناك جلسات أخرى في هذا الموعد."
      : "أُلغيت جلسة هذا اليوم فقط، وتستمر الجلسات الأسبوعية الأخرى كالمعتاد.";
  },
  en: ({ weekly, group }) => {
    if (group) return undefined;
    return weekly
      ? "This ends the weekly booking. No further sessions will take place at this time."
      : "Only this date is affected. Your other weekly sessions will take place as scheduled.";
  },
};

/** The words of a cancelled lesson. */
const cancelled = (open) => ({
  tone: "ended",
  ar: {
    label: "ملغاة",
    title: "أُلغيت الجلسة",
    intro: ({ by }) => CANCELLED_BY.ar[by],
    after: afterCancel.ar,
    open: open.ar,
  },
  en: {
    label: "Cancelled",
    title: "Your session has been cancelled",
    intro: ({ by }) => CANCELLED_BY.en[by],
    after: afterCancel.en,
    open: open.en,
  },
});

const SEE = { ar: "عرض الجلسات", en: "View sessions" };
const PICK = { ar: "اختيار موعد آخر", en: "Choose another time" };

export const LESSON_NOTICES = {
  parent: {
    declined: {
      tone: "ended",
      ar: {
        label: "لم يُقبل",
        title: "لم يُقبل طلب الجلسة",
        intro: "لم يتمكن المعلّم من قبول هذا الموعد. يمكنك اختيار موعد آخر أو معلّم آخر.",
        open: PICK.ar,
      },
      en: {
        label: "Declined",
        title: "Your session request was not accepted",
        intro:
          "Unfortunately, the teacher is unable to accept the session below. We invite you to choose another time or another teacher.",
        open: PICK.en,
      },
    },
    withdrawn: {
      tone: "ended",
      ar: {
        label: "تم السحب",
        title: "سحبت طلب الجلسة",
        intro: "لن تُعقد جلسة لهذا الطلب، وأصبح الموعد متاحًا من جديد.",
        open: SEE.ar,
      },
      en: {
        label: "Withdrawn",
        title: "Your session request has been withdrawn",
        intro: "We confirm that you have withdrawn the request below. No session has been booked.",
        open: SEE.en,
      },
    },
    cancelled: cancelled(SEE),
    joined: {
      tone: "success",
      ar: {
        label: "مؤكدة",
        title: "تم حجز المقعد",
        intro: "حُجز مقعد لطفلك في هذه الجلسة الجماعية:",
        after: () => "سنذكّرك قبل بدء الجلسة بـ 15 دقيقة.",
        open: SEE.ar,
      },
      en: {
        label: "Confirmed",
        title: "Your child's seat is confirmed",
        intro: "We confirm your child's seat in the group session below.",
        after: () =>
          "We will send you a reminder 15 minutes before it starts. You can give up the seat online until then.",
        open: SEE.en,
      },
    },
    left: {
      tone: "ended",
      ar: {
        label: "ملغى",
        title: "أُلغي المقعد",
        intro: ({ by }) =>
          by === "team"
            ? "ألغى فريق تبيان كيدز مقعد طفلك في هذه الجلسة الجماعية."
            : "ألغيت مقعد طفلك في هذه الجلسة الجماعية.",
        open: SEE.ar,
      },
      en: {
        label: "Cancelled",
        title: "Your child's seat has been cancelled",
        intro: ({ by }) =>
          by === "team"
            ? "The Tibyan Kids team has cancelled your child's seat in the group session below."
            : "We confirm that you have cancelled your child's seat in the group session below.",
        open: SEE.en,
      },
    },
  },

  teacher: {
    requested: {
      tone: "info",
      ar: {
        label: "طلب جديد",
        title: "طلب جلسة جديد",
        intro: "طلب ولي أمر جلسة أسبوعية معك. هذا موعد الجلسة الأولى:",
        after: () => "الموعد محجوز لك حتى تقبل الطلب أو ترفضه.",
        open: "الرد على الطلب",
      },
      en: {
        label: "New request",
        title: "You have a new session request",
        intro:
          "A parent has requested a weekly session with you. The details of the first session are below.",
        after: () =>
          "This time is reserved until you respond. Please accept or decline the request at your earliest convenience.",
        open: "Review the request",
      },
    },
    accepted: {
      tone: "success",
      ar: {
        label: "مؤكدة",
        title: "قبلت جلسة جديدة",
        intro: "أصبحت الجلسة الأسبوعية في جدولك، وأبلغنا ولي الأمر. هذه الجلسة الأولى:",
        after: () => "سنذكّرك قبل كل جلسة بـ 15 دقيقة، وعند بدئها.",
        open: SEE.ar,
      },
      en: {
        label: "Confirmed",
        title: "You have accepted a session request",
        intro:
          "The weekly session has been added to your schedule, and the parent has been informed. The details of the first session are below.",
        after: () =>
          "We will send you a reminder 15 minutes before each session and again when it starts.",
        open: SEE.en,
      },
    },
    declined: {
      tone: "ended",
      ar: {
        label: "مرفوض",
        title: "رفضت طلب جلسة",
        intro: "أصبح هذا الموعد متاحًا من جديد، وأبلغنا ولي الأمر.",
        open: SEE.ar,
      },
      en: {
        label: "Declined",
        title: "You have declined a session request",
        intro:
          "We confirm that you have declined the request below. The parent has been informed, and the time is available again.",
        open: SEE.en,
      },
    },
    withdrawn: {
      tone: "ended",
      ar: {
        label: "تم السحب",
        title: "سُحب طلب جلسة",
        intro: "سحب ولي الأمر هذا الطلب، وأصبح الموعد متاحًا من جديد.",
        open: SEE.ar,
      },
      en: {
        label: "Withdrawn",
        title: "A session request has been withdrawn",
        intro:
          "The parent has withdrawn the request below. No action is needed, and the time is available again.",
        open: SEE.en,
      },
    },
    cancelled: cancelled(SEE),
    joined: {
      tone: "success",
      ar: {
        label: "مقعد جديد",
        title: "انضم طفل إلى جلستك الجماعية",
        intro: "حُجز مقعد جديد في هذه الجلسة:",
        open: SEE.ar,
      },
      en: {
        label: "New seat",
        title: "New booking in your group session",
        intro: "A seat has been booked in the group session below.",
        open: SEE.en,
      },
    },
    left: {
      tone: "ended",
      ar: {
        label: "مقعد ملغى",
        title: "أُلغي مقعد في جلستك الجماعية",
        intro: "أصبح أحد المقاعد متاحًا من جديد في هذه الجلسة:",
        open: SEE.ar,
      },
      en: {
        label: "Seat cancelled",
        title: "A seat in your group session was cancelled",
        intro: "A seat in the group session below has been cancelled and is available again.",
        open: SEE.en,
      },
    },
    starting: {
      tone: "soon",
      ar: {
        label: "تذكير",
        title: "تذكير: لديك جلسة بعد قليل",
        intro: "هذه تفاصيل الجلسة:",
        after: ({ hasLink }) =>
          hasLink
            ? "افتح جلساتك واضغط «انضم» حتى يُسجَّل حضورك."
            : "لم تُضف رابط الجلسة بعد. أضفه الآن حتى يتمكن الطفل من الانضمام.",
        open: "فتح الجلسة",
      },
      en: {
        label: "Reminder",
        title: "Reminder: your session starts soon",
        intro: "This is a reminder of your upcoming session. The details are below.",
        after: ({ hasLink }) =>
          hasLink
            ? "Please join from your sessions page so that your attendance is recorded."
            : "The meeting link has not been added yet. Please add it now so that your student can join.",
        open: "Open the session",
      },
    },
    started: {
      tone: "info",
      ar: {
        label: "بدأت الآن",
        title: "بدأت جلستك",
        intro: "حان موعد هذه الجلسة، وقد يكون الطفل بانتظارك:",
        after: ({ hasLink }) =>
          hasLink
            ? "افتح جلساتك واضغط «انضم» حتى يُسجَّل حضورك."
            : "لم تُضف رابط الجلسة بعد. أضفه الآن حتى يتمكن الطفل من الانضمام.",
        open: "الانضمام إلى الجلسة",
      },
      en: {
        label: "Started",
        title: "Your session has started",
        intro: "The session below has now started. Please join as soon as possible.",
        after: ({ hasLink }) =>
          hasLink
            ? "Please join from your sessions page so that your attendance is recorded."
            : "The meeting link has not been added yet. Please add it now so that your student can join.",
        open: "Join the session",
      },
    },
  },
};
