import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  FacebookIcon,
  InstagramIcon,
  WhatsappIcon,
  YoutubeIcon,
} from "@/features/landing/landing-art";
import { useI18n } from "@/i18n/locale-data";
import { apiRequest } from "@/lib/api/client";
import { useMediaQuery } from "@/lib/use-media-query";

/**
 * Where the footer's links go: a section of this page ("#lp-safety"), a page of ours ("/terms") or
 * a full address ("https://...").
 * An empty one is not ready yet: its link shows, as in the design, but opens nothing.
 */
const ADDRESSES = {
  about: "",
  teachers: "",
  careers: "",
  help: "",
  safety: "#lp-safety",
  // One page for both
  terms: "/terms",
  instagram: "",
  youtube: "",
  facebook: "",
  whatsapp: "",
};

const COMPANY = ["about", "teachers", "careers"] as const;
const HELP = ["help", "safety", "terms"] as const;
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
  if (to.startsWith("#") || to.startsWith("mailto:"))
    return (
      <a href={to} aria-label={label}>
        {children}
      </a>
    );
  return (
    <a href={to} target="_blank" rel="noreferrer" aria-label={label}>
      {children}
    </a>
  );
}

/** The support email that a platform admin saved in Settings, if any. The emails show it too. */
function useSupportEmail() {
  const [email, setEmail] = useState<string>();
  useEffect(() => {
    let current = true;
    void apiRequest<{ supportEmail?: string | null }>("/api/v1/platform", {}).then((result) => {
      if (current && result.ok && result.data.supportEmail) setEmail(result.data.supportEmail);
    });
    return () => {
      current = false;
    };
  }, []);
  return email;
}

/**
 * Starts an email to us. A phone opens its email app. Many computers have none, and there a
 * "mailto:" link does nothing, so Gmail opens in a new tab.
 */
function EmailLink({ email }: { email: string }) {
  const phone = useMediaQuery("(pointer: coarse)");
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`;
  return (
    <FooterLink to={phone ? `mailto:${email}` : gmail}>
      <bdi>{email}</bdi>
    </FooterLink>
  );
}

/** The footer's Company, Help and Contact columns. */
export function FooterLinks() {
  const t = useI18n().dict.landing.footer;
  const email = useSupportEmail();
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
        {email && <EmailLink email={email} />}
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
