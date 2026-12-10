import type { JobAnalysis } from "@tlda/shared";
import { Card } from "./Card";
import { Chip } from "./Chip";

export type Salary = JobAnalysis["salary"];

function short(n: number, period: Salary["period"], currency: string): string {
  const symbol = currency === "USD" ? "$" : `${currency} `;
  // Yearly pay reads as "$135k"; hourly keeps its digits.
  if (period !== "hour" && n >= 1000) {
    const k = n / 1000;
    return `${symbol}${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${symbol}${n}`;
}

/** Range text like "$135k–$160k" or "$60–$80/hr". Unknown numbers render as [X], never invented. */
export function formatSalary(s: Salary): string {
  const cur = s.currency ?? "USD";
  const per = s.period === "hour" ? "/hr" : "";
  if (s.low === null && s.high === null) return "[X]";
  if (s.low !== null && s.high !== null && s.low !== s.high) {
    return `${short(s.low, s.period, cur)}–${short(s.high, s.period, cur)}${per}`;
  }
  return `${short((s.low ?? s.high) as number, s.period, cur)}${per}`;
}

export function SalaryCard({ salary }: { salary: Salary }) {
  const badge =
    salary.basis === "listed" ? (
      <Chip tone="outline">Listed</Chip>
    ) : salary.basis === "inferred" ? (
      <Chip tone="highlight">Inferred</Chip>
    ) : null;
  return (
    <Card aria-labelledby="salary-title" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="salary-title" className="font-display text-md font-semibold text-ink">
          Salary signal
        </h2>
        {badge}
      </div>
      <p className="font-mono text-xl font-semibold text-ink">{formatSalary(salary)}</p>
      <p className="font-ui text-xs text-graphite">{salary.note}</p>
    </Card>
  );
}
