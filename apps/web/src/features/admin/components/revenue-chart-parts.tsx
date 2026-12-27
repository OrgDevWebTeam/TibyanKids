import type { Point } from "@/features/admin/utils/revenue";
import { useI18n } from "@/shared/i18n/locale-data";

type ChartTableProps = {
  points: Point[];
  name: (index: number) => string;
  money: (amount: number) => string;
};

/** The same numbers as a table, for screen readers. */
export function ChartTable({ points, name, money }: ChartTableProps) {
  const { dict } = useI18n();
  const t = dict.admin.revenue;
  return (
    <table className="sr-only">
      <caption>{t.chart}</caption>
      <thead>
        <tr>
          <th scope="col">{t.when}</th>
          <th scope="col">{t.revenue}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((item, index) => (
          <tr key={item.from}>
            <th scope="row">{name(index)}</th>
            <td>{money(item.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
