const DOMAIN_NAMES = {
  character: {
    en: "manners and values",
    ar: "الآداب والقيم",
  },
  arabic: {
    en: "Arabic",
    ar: "اللغة العربية",
  },
  future_skills: {
    en: "future skills",
    ar: "مهارات المستقبل",
  },
  faith: {
    en: "faith",
    ar: "الإيمان",
  },
};

export function buildChildStatusSummary({ domains, sufficientDomains, activeDays }) {
  const eligible = domains.filter(
    (item) =>
      sufficientDomains.includes(item.domain) &&
      DOMAIN_NAMES[item.domain] &&
      item.percentage != null,
  );

  const improved = eligible
    .filter((item) => item.change > 0)
    .sort((a, b) => b.change - a.change)[0];

  const reinforcement = eligible
    .filter((item) => item.change < 0)
    .sort((a, b) => a.change - b.change)[0];

  const steady = eligible.find((item) => item.trend === "steady");

  const summary = { en: "", ar: "" };

  if (improved) {
    const name = DOMAIN_NAMES[improved.domain];

    summary.en = `Recent learning shows progress in ${name.en}.`;

    summary.ar = `تُظهر الأنشطة الأخيرة تقدمًا في ${name.ar}.`;
  } else if (steady) {
    const name = DOMAIN_NAMES[steady.domain];

    summary.en = `Recent results remain steady in ${name.en}.`;

    summary.ar = `تُظهر النتائج الأخيرة استقرارًا في ${name.ar}.`;
  } else if (eligible.length > 0) {
    summary.en = "Recent learning provides a clearer picture of your child's progress.";

    summary.ar = "تساعد الأنشطة الأخيرة على تكوين صورة أوضح عن تقدم طفلك.";
  } else if (activeDays === 0) {
    return {
      en: "No recent learning activity has been recorded. Every new activity is an opportunity to grow.",
      ar: "لم تُسجّل أنشطة تعليمية مؤخرًا. كل نشاط جديد فرصة للنمو والتقدم.",
    };
  } else {
    return {
      en: "More learning evidence will help build a clearer picture of your child's progress.",
      ar: "ستساعد المزيد من الشواهد التعليمية على تكوين صورة أوضح عن تقدم طفلك.",
    };
  }

  if (reinforcement) {
    const name = DOMAIN_NAMES[reinforcement.domain];

    summary.en += ` Gentle practice in ${name.en} may help reinforce learning.`;

    summary.ar += ` قد يساعد التدريب التدريجي في ${name.ar} على تعزيز التعلم.`;
  }

  return summary;
}
