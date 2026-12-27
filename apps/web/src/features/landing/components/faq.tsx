import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { PlusIcon } from "./landing-art";
import { useI18n } from "@/shared/i18n/locale-data";
import { AGES, ageRange } from "@/features/landing/utils/ages";

/** Questions parents ask: one answer open at a time. */
export function Faq() {
  const { dict, locale } = useI18n();
  const t = dict.landing.faq;
  const range = ageRange(locale, dict.landing, AGES);
  return (
    <section id="lp-faq" className="lp-sec" aria-labelledby="lp-faq-title">
      <div className="lp-wrap lp-faq-wrap">
        <div className="lp-faq-intro lp-reveal">
          <h2 id="lp-faq-title">{t.title}</h2>
          <p>{t.sub}</p>
          <Link className="lp-btn lp-btn-fun" to={`/${locale}/sign-up`}>
            {dict.landing.create}
          </Link>
        </div>
        <div className="lp-faq lp-reveal">
          {[t.q1, t.q2, t.q3, t.q4, t.q5, t.q6, t.q7].map(({ question, answer }, index) => (
            <details key={index} name="lp-faq">
              <summary>
                {question}
                <PlusIcon />
              </summary>
              <p>{fill(answer, { range })}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
