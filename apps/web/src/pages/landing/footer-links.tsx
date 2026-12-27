import { type ComponentType, useEffect, useState } from "react";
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

/** What a platform admin saved in Settings. The footer shows only what is there. */
type Contacts = {
  supportEmail?: string | null;
  instagramUrl?: string | null;
  youtubeUrl?: string | null;
  facebookUrl?: string | null;
  whatsappNumber?: string | null;
};

function useContacts() {
  const [contacts, setContacts] = useState<Contacts>({});
  useEffect(() => {
    let current = true;
    void apiRequest<Contacts>("/api/v1/platform", {}).then((result) => {
      if (current && result.ok) setContacts(result.data);
    });
    return () => {
      current = false;
    };
  }, []);
  return contacts;
}

/**
 * Starts an email to us. A phone opens its email app. Many computers have none, and there a
 * "mailto:" link does nothing, so Gmail opens in a new tab.
 */
function EmailLink({ email }: { email: string }) {
  const phone = useMediaQuery("(pointer: coarse)");
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`;
  return (
    <a
      {...(phone ? { href: `mailto:${email}` } : { href: gmail, target: "_blank" })}
      rel="noreferrer"
    >
      <bdi>{email}</bdi>
    </a>
  );
}

/** The footer's Help and Contact columns. */
export function FooterLinks() {
  const { dict, locale } = useI18n();
  const t = dict.landing.footer;
  const { supportEmail, instagramUrl, youtubeUrl, facebookUrl, whatsappNumber } = useContacts();
  const accounts: [keyof typeof t.links, ComponentType, string | null | undefined][] = [
    ["instagram", InstagramIcon, instagramUrl],
    ["youtube", YoutubeIcon, youtubeUrl],
    ["facebook", FacebookIcon, facebookUrl],
    // WhatsApp's own address for a chat takes the digits alone
    ["whatsapp", WhatsappIcon, whatsappNumber && `https://wa.me/${whatsappNumber.slice(1)}`],
  ];
  const added = accounts.filter(([, , address]) => address);
  return (
    <>
      <nav aria-label={t.help}>
        <h3>{t.help}</h3>
        <ul>
          <li>
            <Link to={`/${locale}/terms#terms-contact`}>{t.links.safety}</Link>
          </li>
          <li>
            <Link to={`/${locale}/terms`}>{t.links.terms}</Link>
          </li>
        </ul>
      </nav>
      {(supportEmail || added.length > 0) && (
        <div className="lp-foot-contact">
          <h3>{t.contact}</h3>
          {supportEmail && <EmailLink email={supportEmail} />}
          {added.length > 0 && (
            <div className="lp-socials">
              {added.map(([name, Icon, address]) => (
                <a
                  key={name}
                  href={address ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t.links[name]}
                >
                  <Icon />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
