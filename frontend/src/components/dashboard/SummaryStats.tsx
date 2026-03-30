"use client";

import { useMemo } from "react";
import { BillRecord } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { computeElectricCost, computeGasCost } from "@/lib/utils";
import { TrendingUp, TrendingDown, Zap, Flame } from "lucide-react";

// ─── helpers ────────────────────────────────────────────────────────────────

function electricKwh(bill: BillRecord): number {
  if (bill.electric_peak_usage != null) {
    return (
      (bill.electric_peak_usage ?? 0) +
      (bill.electric_part_peak_usage ?? 0) +
      (bill.electric_off_peak_usage ?? 0)
    );
  }
  return bill.electric_non_peak_usage ?? 0;
}

function avgOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function pctChange(curr: number | null, prev: number | null): number | null {
  if (curr == null || prev == null || prev === 0) return null;
  return ((curr - prev) / Math.abs(prev)) * 100;
}

// ─── seasons ────────────────────────────────────────────────────────────────

type Season = "Spring" | "Summer" | "Fall" | "Winter";
const SEASON_MONTHS: Record<Season, number[]> = {
  Spring: [3, 4, 5],
  Summer: [6, 7, 8],
  Fall:   [9, 10, 11],
  Winter: [12, 1, 2],
};
const SEASONS: Season[] = ["Spring", "Summer", "Fall", "Winter"];

// ─── data model ─────────────────────────────────────────────────────────────

interface PeriodStats {
  kwh:  number | null;
  cost: number | null;
  yoy:  number | null;
}

function computeData(bills: BillRecord[]) {
  if (bills.length === 0) return null;

  const thisYear = Math.max(...bills.map((b) => b.billing_year));
  const lastYear = thisYear - 1;
  const ty = bills.filter((b) => b.billing_year === thisYear);
  const ly = bills.filter((b) => b.billing_year === lastYear);

  const tyMonths = new Set(ty.map((b) => b.billing_month));
  const lyComp = ly.filter((b) => tyMonths.has(b.billing_month));

  function elec(curr: BillRecord[], prev: BillRecord[]): PeriodStats {
    const kwhC = avgOf(curr.map(electricKwh));
    const kwhP = avgOf(prev.map(electricKwh));
    return { kwh: kwhC, cost: avgOf(curr.map(computeElectricCost)), yoy: pctChange(kwhC, kwhP) };
  }

  function gas(curr: BillRecord[], prev: BillRecord[]): PeriodStats {
    const vals = (bs: BillRecord[]) =>
      bs.map((b) => b.gas_usage).filter((v): v is number => v != null);
    const kwhC = avgOf(vals(curr));
    const kwhP = avgOf(vals(prev));
    return { kwh: kwhC, cost: avgOf(curr.map(computeGasCost)), yoy: pctChange(kwhC, kwhP) };
  }

  const electricSeasons = SEASONS.reduce((acc, s) => {
    const ms = SEASON_MONTHS[s];
    acc[s] = elec(ty.filter((b) => ms.includes(b.billing_month)), ly.filter((b) => ms.includes(b.billing_month)));
    return acc;
  }, {} as Record<Season, PeriodStats>);

  const gasSeasons = SEASONS.reduce((acc, s) => {
    const ms = SEASON_MONTHS[s];
    acc[s] = gas(ty.filter((b) => ms.includes(b.billing_month)), ly.filter((b) => ms.includes(b.billing_month)));
    return acc;
  }, {} as Record<Season, PeriodStats>);

  return {
    thisYear,
    electric: { yearly: elec(ty, lyComp), seasons: electricSeasons },
    gas:      { yearly: gas(ty, lyComp),  seasons: gasSeasons },
  };
}

// ─── sub-components ─────────────────────────────────────────────────────────

function YoyArrow({ pct }: { pct: number | null }) {
  if (pct == null) return null;
  const up = pct > 0;
  return (
    <span
      className={`flex items-center gap-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
        up ? "text-red-500" : "text-emerald-600"
      }`}
    >
      {up ? <TrendingUp className="w-3 h-3 flex-shrink-0" /> : <TrendingDown className="w-3 h-3 flex-shrink-0" />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

function StatCard({ label, stats, unit }: { label: string; stats: PeriodStats; unit: string }) {
  return (
    <div className="bg-white rounded-lg border border-slate-200 px-3 py-2.5 flex flex-col gap-1.5 min-w-0">
      <div className="flex items-start justify-between gap-1">
        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide leading-tight truncate">
          {label}
        </span>
        <YoyArrow pct={stats.yoy} />
      </div>
      <div>
        <p className="text-base font-bold text-slate-900 leading-tight tabular-nums">
          {stats.kwh != null ? Math.round(stats.kwh).toLocaleString() : "—"}
          <span className="text-xs font-normal text-slate-400 ml-1">{unit}</span>
        </p>
        <p className="text-xs text-slate-500 leading-tight mt-0.5">
          {stats.cost != null ? `${formatCurrency(stats.cost)} / mo` : "—"}
        </p>
      </div>
    </div>
  );
}

// ─── main export ────────────────────────────────────────────────────────────

export default function SummaryStatsGrid({ bills }: { bills: BillRecord[] }) {
  const data = useMemo(() => computeData(bills), [bills]);
  if (!data) return null;

  return (
    <div className="space-y-2">
      {/* Row 1 — Electricity */}
      <div>
        <div className="flex items-center gap-1.5 mb-1.5">
          <Zap className="w-3.5 h-3.5 text-blue-600" />
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">
            Electricity · {data.thisYear}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <StatCard label={`${data.thisYear} Avg`} stats={data.electric.yearly} unit="kWh" />
          {SEASONS.map((s) => (
            <StatCard key={s} label={s} stats={data.electric.seasons[s]} unit="kWh" />
          ))}
        </div>
      </div>

      {/* Row 2 — Gas */}
      <div>
        <div className="flex items-center gap-1.5 mb-1.5">
          <Flame className="w-3.5 h-3.5 text-orange-500" />
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">
            Gas · {data.thisYear}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <StatCard label={`${data.thisYear} Avg`} stats={data.gas.yearly} unit="therms" />
          {SEASONS.map((s) => (
            <StatCard key={s} label={s} stats={data.gas.seasons[s]} unit="therms" />
          ))}
        </div>
      </div>
    </div>
  );
}
