import { Dialog, buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";

/** Parents see every session before they have a child, but book only for one: add them first. */
export function NeedChildDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.sessions.book;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.noChildTitle}
      closeLabel={dict.sessions.past.close}
      actions={
        <Link to={`/${locale}/dashboard/add-child`} className={buttonClasses("primary")}>
          {dict.dashboard.addChild}
        </Link>
      }
    >
      {t.noChildBody}
    </Dialog>
  );
}
