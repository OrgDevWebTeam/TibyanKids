// The sentence about the child on "Status at a glance" (Figma "Parent Dashboard", section 1:
// "Layla is growing steadily. Kindness is shining; Arabic letters need a little practice."), from the
// XP of each planet. The Arabic takes no verb with the child's name, so it suits a girl and a boy.
const NAMES = {
  character: { en: "Manners", ar: "الأخلاق" },
  arabic: { en: "Arabic", ar: "العربية" },
  quran: { en: "Quran", ar: "القرآن" },
  future_skills: { en: "Stories", ar: "القصص" },
  faith: { en: "Faith", ar: "الإيمان" },
};
const VERB = { future_skills: ["are", "need"], character: ["are", "need"] };

/** `domains`: weeklyPlanetXp's. `onTrack`: whether the week holds enough to say it. */
export function buildChildStatusSummary({ name, domains, onTrack, activeDays }) {
  const earned = domains.filter((item) => item.xp > 0).sort((a, b) => b.xp - a.xp);
  const best = earned[0];

  if (!best) {
    return activeDays === 0
      ? {
          en: "No recent learning activity has been recorded. Every new activity is an opportunity to grow.",
          ar: "لم تُسجّل أنشطة تعليمية مؤخرًا. كل نشاط جديد فرصة للنمو والتقدم.",
        }
      : {
          en: `${name} has been learning this week. The first XP is close.`,
          ar: `${name}: تعلّم هذا الأسبوع، وأول نقاط الخبرة قريبة.`,
        };
  }

  // The planet that went down the most, or else the one with the least XP among those started
  const others = domains.filter((item) => item !== best && item.trend !== null);
  const practice = others.sort((a, b) => a.change - b.change || a.xp - b.xp)[0];
  const weak = practice && (practice.change < 0 || practice.xp < best.xp) ? practice : null;

  const [is] = VERB[best.domain] ?? ["is"];
  const opening = onTrack
    ? { en: `${name} is growing steadily.`, ar: `${name}: نموّ ثابت.` }
    : { en: `${name} has made a start this week.`, ar: `${name}: بداية جيدة هذا الأسبوع.` };
  const shining = {
    en: `${NAMES[best.domain].en} ${is} shining`,
    ar: `الأكثر تألقًا: ${NAMES[best.domain].ar}`,
  };
  if (!weak) return { en: `${opening.en} ${shining.en}.`, ar: `${opening.ar} ${shining.ar}.` };

  const need = VERB[weak.domain]?.[1] ?? "needs";
  return {
    en: `${opening.en} ${shining.en}; ${NAMES[weak.domain].en} ${need} a little practice.`,
    ar: `${opening.ar} ${shining.ar}، ويفيد قليل من التدريب في ${NAMES[weak.domain].ar}.`,
  };
}
