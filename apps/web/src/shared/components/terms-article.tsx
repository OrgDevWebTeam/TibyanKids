import { Fragment, type ReactNode } from "react";
import { useI18n } from "@/shared/i18n/locale-data";

// The terms and the privacy policy as one reading column (Figma "Parent Dashboard", section 15,
// "Privacy Policy" frames: 720px). The public page and the dashboard's page both show it. The
// design's notes for the lawyer (the draft banner, the date and every "[… · LEGAL REVIEW]") stay in
// Figma, and no blank to fill in is shown (Osama, 27/12). The 14 days are the team's decision
// (apps/api/docs/audio-retention.md): change both.

type Section = {
  heading: string;
  lead?: string;
  clauses?: string[];
  items?: string[];
  end?: string;
  /** Clauses that come after the list. */
  after?: string[];
};

/** The text between two `**` is bold. */
const withBold = (text: string) =>
  text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

/** `background` is drawn behind the text, over the whole length of the page. */
export function TermsArticle({ background }: { background: ReactNode }) {
  const { dict } = useI18n();
  const t = dict.terms;
  const sections: [string, Section][] = Object.entries(t.sections);

  return (
    <div className="relative flex-1 overflow-clip">
      {background}
      <article className="relative z-10 mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 pt-8 pb-12">
        <h1 className="text-[2rem] leading-10 font-bold text-ink rtl:leading-12">{t.title}</h1>
        <div className="flex flex-col gap-2 leading-6 font-medium text-ink rtl:leading-7">
          <p>{t.provider}</p>
          <p>{t.intro}</p>
        </div>
        {sections.map(([key, section]) => (
          <Fragment key={key}>
            <hr className="border-line" />
            {/* A link opens the page here: "/terms#terms-contact" */}
            <section
              id={"terms-" + key}
              className="flex scroll-mt-6 flex-col gap-2 leading-6 font-medium text-ink rtl:leading-7"
            >
              <h2 className="text-xl leading-7 font-bold rtl:leading-8">{section.heading}</h2>
              {section.lead && <p>{section.lead}</p>}
              {section.clauses?.map((clause) => (
                <p key={clause}>{withBold(clause)}</p>
              ))}
              {section.items && (
                <ul className="flex list-disc flex-col gap-1 ps-6">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              {section.end && <p>{section.end}</p>}
              {section.after?.map((clause) => (
                <p key={clause}>{withBold(clause)}</p>
              ))}
            </section>
          </Fragment>
        ))}
      </article>
    </div>
  );
}
