import { useI18n } from "@/i18n/locale-data";
import { CARD_CLASS, Heading, useBilling, useSubscriptionHome } from "./parts";
import { PaymentsTable, usePayments } from "./payments-table";

/** Every payment with its receipt (Figma "Parent Dashboard", section 12A, Receipts). */
export function Component() {
  const t = useI18n().dict.subscription;
  const home = useSubscriptionHome();
  const { subscription } = useBilling().billing;
  const { payments, reload } = usePayments();
  return (
    <>
      <Heading
        title={t.receipts.title}
        intro={t.receipts.intro}
        back={subscription ? undefined : { to: home, label: t.back }}
      />
      <section className={CARD_CLASS}>
        <PaymentsTable payments={payments} reload={reload} empty={t.history.empty} />
      </section>
    </>
  );
}
