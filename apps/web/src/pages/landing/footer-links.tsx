import { type ComponentType, type ReactNode } from "react";
import { Link } from "react-router";
import {
  FacebookIcon,
  InstagramIcon,
  WhatsappIcon,
  YoutubeIcon,
} from "@/features/landing/landing-art";
import { useI18n } from "@/i18n/locale-data";

/**
 * Where the footer's links go: a page of ours ("/terms") or a full address ("https://...").
 * An empty one is not ready yet: its link shows, as in the design, but opens nothing.
 */
const ADDRESSES = {
  about: "",
  teachers: "",
  careers: "",
  help: "",
  // The privacy policy is a part of the terms page
  privacy: "/terms",
  safety: "",
  terms: "/terms",
  instagram: "",
  youtube: "",
  facebook: "",
  whatsapp: "",
};
const EMAIL = "";
/** The design's example, shown until there is a real one. */
const EXAMPLE_EMAIL = "hello@example.com";

const COMPANY = ["about", "teachers", "careers"] as const;
const HELP = ["help", "privacy", "safety", "terms"] as const;
const SOCIALS: ["instagram" | "youtube" | "facebook" | "whatsapp", ComponentType][] = [
  ["instagram", InstagramIcon],
  ["youtube", YoutubeIcon],
  ["facebook", FacebookIcon],
  ["whatsapp", WhatsappIcon],
];

function FooterLink({ to, label, children }: { to: string; label?: string; children: ReactNode }) {
  const { locale } = useI18n();
  if (!to)
    return (
      <span role="link" aria-disabled="true" aria-label={label}>
        {children}
      </span>
    );
  if (to.startsWith("/"))
    return (
      <Link to={`/${locale}${to}`} aria-label={label}>
        {children}
      </Link>
    );
  return (
    <a href={to} target="_blank" rel="noreferrer" aria-label={label}>
      {children}
    </a>
  );
}

/** The footer's Company, Help and Contact columns. */
export function FooterLinks() {
  const t = useI18n().dict.landing.footer;
  return (
    <>
      {(
        [
          [t.company, COMPANY],
          [t.help, HELP],
        ] as const
      ).map(([title, names]) => (
        <nav key={title} aria-label={title}>
          <h3>{title}</h3>
          <ul>
            {names.map((name) => (
              <li key={name}>
                <FooterLink to={ADDRESSES[name]}>{t.links[name]}</FooterLink>
              </li>
            ))}
          </ul>
        </nav>
      ))}
      <div>
        <h3>{t.contact}</h3>
        <FooterLink to={EMAIL && `mailto:${EMAIL}`}>
          <bdi>{EMAIL || EXAMPLE_EMAIL}</bdi>
        </FooterLink>
        <div className="lp-socials">
          {SOCIALS.map(([name, Icon]) => (
            <FooterLink key={name} to={ADDRESSES[name]} label={t.links[name]}>
              <Icon />
            </FooterLink>
          ))}
        </div>
      </div>
    </>
  );
}
