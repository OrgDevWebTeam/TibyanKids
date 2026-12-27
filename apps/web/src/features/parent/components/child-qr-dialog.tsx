import { useId } from "react";
import { clockOf } from "@/shared/api/child-login-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { ShieldCheckIcon } from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { type SidebarChild } from "@/shared/components/parent-sidebar";
import { DashboardDialog, DialogClose } from "@/shared/components/dashboard-dialog";
import { QrImage } from "./qr-image";
import { useChildLoginCode } from "@/features/parent/hooks/use-child-login-code";

// "QR code pop-up" ("tibyan v2", Child menu → QR code): the child scans it with their own device
// and is signed in there (docs/contracts/child-login.md). The header (the child's avatar, "Sign-in
// QR code" and the child's age line, ✕), the QR on a white card in both themes, and the info panel
// ("New code in 01:00:00", and when it changes). A code works once, for an hour: when it was used or
// the clock reaches zero a new one takes its place. Closing the pop-up does not end the code.

/** The child's QR code in a dialog. */
export function ChildQrDialog({
  child,
  open,
  onClose,
}: {
  child: SidebarChild;
  open: boolean;
  onClose: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.childLogin;
  const titleId = useId();
  // The same code as the card on Child Profile.
  const { status, left, link, load } = useChildLoginCode(child.id, open);

  return (
    <DashboardDialog open={open} labelledBy={titleId} width="max-w-[480px]" onEscape={onClose}>
      <div className="flex items-center gap-3 pe-12">
        <Avatar name={child.name} size="header" photo={child.photo} />
        <div className="flex min-w-0 flex-col">
          <h2 id={titleId} className="text-xl leading-7 font-bold text-ink">
            {t.qrTitle}
          </h2>
          <p className="text-sm leading-5 text-ink-muted">{child.details}</p>
        </div>
      </div>
      <DialogClose label={t.close} onClick={onClose} />

      <div className="grid min-h-[266px] place-items-center rounded-2xl border border-line bg-white p-4">
        {status === "ready" && (
          <QrImage
            value={link}
            label={t.qrLabel.replace("{name}", child.name)}
            className="size-[232px] text-[#1a1238]"
          />
        )}
        {status === "loading" && (
          <div
            role="status"
            aria-label={t.making}
            className="size-[232px] animate-pulse rounded-xl bg-[#ece9f6] motion-reduce:animate-none"
          />
        )}
        {status === "failed" && (
          <div role="alert" className="flex flex-col items-center gap-3 text-center">
            <p className="leading-6 text-[#1a1238]">{t.failed}</p>
            <button
              type="button"
              onClick={() => void load()}
              className={`inline-flex min-h-control items-center rounded-button bg-primary px-4 leading-5 font-bold text-on-primary hover:brightness-105 ${FOCUS_RING}`}
            >
              {t.retry}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 rounded-xl bg-info-tint p-4">
        <ShieldCheckIcon className="size-5 shrink-0 text-info" />
        <div className="flex flex-col text-sm leading-5">
          <p className="font-bold text-ink">
            {t.newCodeIn.split("{time}")[0]}
            <time dateTime={`PT${left}S`} className="tabular-nums">
              {clockOf(left)}
            </time>
            {t.newCodeIn.split("{time}")[1]}
          </p>
          <p className="text-info">{t.changes}</p>
        </div>
      </div>
    </DashboardDialog>
  );
}
