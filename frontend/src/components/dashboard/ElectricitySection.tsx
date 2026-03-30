"use client";

import { useMemo, useCallback } from "react";
import {
  ComposedChart,
  Bar,
  Line,
  LineChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { useState } from "react";
import { Zap, TrendingUp, TrendingDown, Info, X } from "lucide-react";
import { BillRecord } from "@/lib/types";
import { computeElectricCost } from "@/lib/utils";

// ─── constants ───────────────────────────────────────────────────────────────

const CHART_H = 300;

// ─── helpers ─────────────────────────────────────────────────────────────────

function shortLabel(period: string): string {
  const [y, m] = period.split("-");
  return new Date(+y, +m - 1).toLocaleString("en-US", { month: "short" }) + ` '${y.slice(2)}`;
}

function fullLabel(period: string): string {
  const [y, m] = period.split("-");
  return new Date(+y, +m - 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}

function priorYearPeriod(period: string): string {
  const [y, m] = period.split("-");
  return `${+y - 1}-${m}`;
}

function periodRange(bills: BillRecord[]): string {
  if (bills.length === 0) return "";
  const fmt = (p: string) => {
    const [y, m] = p.split("-");
    return new Date(+y, +m - 1).toLocaleString("en-US", { month: "short", year: "numeric" });
  };
  return `${fmt(bills[0].billing_period)} – ${fmt(bills[bills.length - 1].billing_period)}`;
}

function totalElecKwh(b: BillRecord): number {
  if (b.electric_peak_usage != null) {
    return (b.electric_peak_usage ?? 0) + (b.electric_part_peak_usage ?? 0) + (b.electric_off_peak_usage ?? 0);
  }
  return b.electric_non_peak_usage ?? 0;
}

function niceCeil(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function pctDiff(curr: number, prev: number): number | null {
  if (!prev) return null;
  return ((curr - prev) / Math.abs(prev)) * 100;
}

function avgOf(vals: number[]): number | null {
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

// ─── tooltip UI ──────────────────────────────────────────────────────────────

interface TooltipRow {
  label: string;
  current: string;
  prior: string | null;
  pct: number | null;
}

function DeltaBadge({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-slate-300 text-[10px]">—</span>;
  const up = pct > 0;
  return (
    <span className={`flex items-center gap-0.5 text-[10px] font-semibold tabular-nums ${up ? "text-red-500" : "text-emerald-600"}`}>
      {up ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

function TooltipCard({ period, rows }: { period: string; rows: TooltipRow[] }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-lg p-3 text-xs min-w-[240px] pointer-events-none">
      <p className="font-semibold text-slate-800">{fullLabel(period)}</p>
      <p className="text-[10px] text-slate-400 mb-2.5">vs {fullLabel(priorYearPeriod(period))}</p>
      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="grid items-center gap-x-3" style={{ gridTemplateColumns: "1fr auto auto auto" }}>
            <span className="text-slate-500">{row.label}</span>
            <span className="text-slate-900 font-semibold tabular-nums text-right">{row.current}</span>
            <span className="text-slate-400 tabular-nums text-right">{row.prior ?? "—"}</span>
            <DeltaBadge pct={row.pct} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── info cards ──────────────────────────────────────────────────────────────

function MiniStatCard({
  label,
  value,
  pct,
}: {
  label: string;
  value: string;
  pct?: number | null;
}) {
  return (
    <div className="bg-slate-50 rounded-lg border border-slate-100 px-2.5 py-2 min-w-0">
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="text-[10px] font-medium text-slate-500 leading-tight truncate">{label}</span>
        <DeltaBadge pct={pct ?? null} />
      </div>
      <p className="text-sm font-bold text-slate-800 leading-tight tabular-nums truncate">{value}</p>
    </div>
  );
}

function MaxMinCard({
  maxLabel, maxVal,
  minLabel, minVal,
}: {
  maxLabel: string; maxVal: string;
  minLabel: string; minVal: string;
}) {
  return (
    <div className="bg-slate-50 rounded-lg border border-slate-100 px-2.5 py-2 col-span-2 min-w-0">
      <p className="text-[10px] font-medium text-slate-500 mb-1.5">12-Month Range</p>
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] text-slate-400 flex-shrink-0">High</span>
          <span className="font-bold text-red-500 tabular-nums">{maxVal}</span>
          <span className="text-[10px] text-slate-400 truncate">{maxLabel}</span>
        </div>
        <div className="w-px h-4 bg-slate-200 flex-shrink-0" />
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] text-slate-400 flex-shrink-0">Low</span>
          <span className="font-bold text-emerald-600 tabular-nums">{minVal}</span>
          <span className="text-[10px] text-slate-400 truncate">{minLabel}</span>
        </div>
      </div>
    </div>
  );
}

// ─── data transforms ─────────────────────────────────────────────────────────

function buildUsageData(bills: BillRecord[]) {
  return bills.map((b) => {
    const hasTOU = b.electric_part_peak_usage != null || b.electric_off_peak_usage != null;
    const peak = b.electric_peak_usage ?? 0;
    const partPeak = hasTOU ? (b.electric_part_peak_usage ?? 0) : 0;
    const offPeak = hasTOU ? (b.electric_off_peak_usage ?? 0) : (b.electric_non_peak_usage ?? 0);
    return { period: shortLabel(b.billing_period), rawPeriod: b.billing_period, peak, partPeak, offPeak, total: peak + partPeak + offPeak };
  });
}

function buildRateData(bills: BillRecord[]) {
  return bills.map((b) => ({
    period: shortLabel(b.billing_period),
    rawPeriod: b.billing_period,
    peak: b.electric_peak_rate ?? null,
    partPeak: b.electric_part_peak_rate ?? null,
    offPeak: b.electric_off_peak_rate ?? b.electric_non_peak_rate ?? null,
  }));
}

function buildCostData(bills: BillRecord[]) {
  return bills.map((b) => ({
    period: shortLabel(b.billing_period),
    rawPeriod: b.billing_period,
    cost: parseFloat(computeElectricCost(b).toFixed(2)),
  }));
}

// ─── axis props ───────────────────────────────────────────────────────────────

const xAxisProps = {
  tick: { fontSize: 10 },
  interval: 0 as const,
  angle: -45,
  textAnchor: "end" as const,
  height: 42,
};

// ─── tooltip payload types ────────────────────────────────────────────────────
// Recharts types its Payload.payload as optional, so we cast via `any` inside

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RCTooltipProps = any;

// ─── chart components ─────────────────────────────────────────────────────────

function UsageChart({
  bills, billMap, yDomain, hasGranular,
}: {
  bills: BillRecord[];
  billMap: Map<string, BillRecord>;
  yDomain: [number, number];
  hasGranular: boolean;
}) {
  const data = useMemo(() => buildUsageData(bills), [bills]);

  const tooltip = useCallback(
    ({ active, payload }: RCTooltipProps) => {
      if (!active || !payload?.length) return null;
      const d = payload[0].payload as ReturnType<typeof buildUsageData>[number];
      const py = billMap.get(priorYearPeriod(d.rawPeriod));
      const pyTotal = py ? totalElecKwh(py) : null;
      const pyPeak = py?.electric_peak_usage ?? null;
      const pyPartPeak = py?.electric_part_peak_usage ?? null;
      const pyOffPeak = py
        ? (py.electric_part_peak_usage != null ? (py.electric_off_peak_usage ?? 0) : (py.electric_non_peak_usage ?? 0))
        : null;

      const rows: TooltipRow[] = [
        { label: "Peak kWh", current: d.peak.toLocaleString(), prior: pyPeak != null ? pyPeak.toLocaleString() : null, pct: pyPeak != null ? pctDiff(d.peak, pyPeak) : null },
      ];
      if (hasGranular) {
        rows.push({ label: "Part-Peak kWh", current: d.partPeak.toLocaleString(), prior: pyPartPeak != null ? pyPartPeak.toLocaleString() : null, pct: pyPartPeak != null ? pctDiff(d.partPeak, pyPartPeak) : null });
        rows.push({ label: "Off-Peak kWh", current: d.offPeak.toLocaleString(), prior: pyOffPeak != null ? pyOffPeak.toLocaleString() : null, pct: pyOffPeak != null ? pctDiff(d.offPeak, pyOffPeak) : null });
      } else {
        rows.push({ label: "Non-Peak kWh", current: d.offPeak.toLocaleString(), prior: pyOffPeak != null ? pyOffPeak.toLocaleString() : null, pct: pyOffPeak != null ? pctDiff(d.offPeak, pyOffPeak) : null });
      }
      rows.push({ label: "Total kWh", current: d.total.toLocaleString(), prior: pyTotal != null ? pyTotal.toLocaleString() : null, pct: pyTotal != null ? pctDiff(d.total, pyTotal) : null });
      return <TooltipCard period={d.rawPeriod} rows={rows} />;
    },
    [billMap, hasGranular]
  );

  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <ComposedChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="period" {...xAxisProps} />
        <YAxis tick={{ fontSize: 10 }} domain={yDomain} width={38} />
        <Tooltip content={tooltip} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
        <Bar dataKey="peak" name="Peak kWh" stackId="a" fill="#ef4444" />
        {hasGranular && <Bar dataKey="partPeak" name="Part-Peak kWh" stackId="a" fill="#f97316" />}
        <Bar dataKey="offPeak" name={hasGranular ? "Off-Peak kWh" : "Non-Peak kWh"} stackId="a" fill="#93c5fd" />
        <Line type="monotone" dataKey="total" name="Total kWh" stroke="#1d4ed8" strokeWidth={2} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function RateChart({
  bills, billMap, yDomain, hasGranular,
}: {
  bills: BillRecord[];
  billMap: Map<string, BillRecord>;
  yDomain: [number, number];
  hasGranular: boolean;
}) {
  const data = useMemo(() => buildRateData(bills), [bills]);

  const tooltip = useCallback(
    ({ active, payload }: RCTooltipProps) => {
      if (!active || !payload?.length) return null;
      const d = payload[0].payload as ReturnType<typeof buildRateData>[number];
      const py = billMap.get(priorYearPeriod(d.rawPeriod));
      const rows: TooltipRow[] = [
        {
          label: "Peak $/kWh",
          current: d.peak != null ? `$${d.peak.toFixed(4)}` : "—",
          prior: py?.electric_peak_rate != null ? `$${py.electric_peak_rate.toFixed(4)}` : null,
          pct: d.peak != null && py?.electric_peak_rate != null ? pctDiff(d.peak, py.electric_peak_rate) : null,
        },
      ];
      if (hasGranular) {
        const pyPP = py?.electric_part_peak_rate ?? null;
        rows.push({ label: "Part-Peak $/kWh", current: d.partPeak != null ? `$${d.partPeak.toFixed(4)}` : "—", prior: pyPP != null ? `$${pyPP.toFixed(4)}` : null, pct: d.partPeak != null && pyPP != null ? pctDiff(d.partPeak, pyPP) : null });
      }
      const pyOP = py?.electric_off_peak_rate ?? py?.electric_non_peak_rate ?? null;
      rows.push({ label: hasGranular ? "Off-Peak $/kWh" : "Non-Peak $/kWh", current: d.offPeak != null ? `$${d.offPeak.toFixed(4)}` : "—", prior: pyOP != null ? `$${pyOP.toFixed(4)}` : null, pct: d.offPeak != null && pyOP != null ? pctDiff(d.offPeak, pyOP) : null });
      return <TooltipCard period={d.rawPeriod} rows={rows} />;
    },
    [billMap, hasGranular]
  );

  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <LineChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="period" {...xAxisProps} />
        <YAxis tick={{ fontSize: 10 }} domain={yDomain} tickFormatter={(v) => `$${Number(v).toFixed(2)}`} width={42} />
        <Tooltip content={tooltip} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
        <Line type="monotone" dataKey="peak" name="Peak" stroke="#ef4444" strokeWidth={2} dot={{ r: 2 }} connectNulls />
        {hasGranular && <Line type="monotone" dataKey="partPeak" name="Part-Peak" stroke="#f97316" strokeWidth={2} dot={{ r: 2 }} connectNulls />}
        <Line type="monotone" dataKey="offPeak" name={hasGranular ? "Off-Peak" : "Non-Peak"} stroke="#22c55e" strokeWidth={2} dot={{ r: 2 }} connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}

function CostChart({
  bills, billMap, yDomain,
}: {
  bills: BillRecord[];
  billMap: Map<string, BillRecord>;
  yDomain: [number, number];
}) {
  const data = useMemo(() => buildCostData(bills), [bills]);

  const tooltip = useCallback(
    ({ active, payload }: RCTooltipProps) => {
      if (!active || !payload?.length) return null;
      const d = payload[0].payload as ReturnType<typeof buildCostData>[number];
      const py = billMap.get(priorYearPeriod(d.rawPeriod));
      const priorCost = py ? computeElectricCost(py) : null;
      const rows: TooltipRow[] = [
        { label: "Electric Cost", current: `$${d.cost.toFixed(2)}`, prior: priorCost != null ? `$${priorCost.toFixed(2)}` : null, pct: priorCost != null ? pctDiff(d.cost, priorCost) : null },
      ];
      return <TooltipCard period={d.rawPeriod} rows={rows} />;
    },
    [billMap]
  );

  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <ComposedChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="period" {...xAxisProps} />
        <YAxis tick={{ fontSize: 10 }} domain={yDomain} tickFormatter={(v) => `$${v}`} width={40} />
        <Tooltip content={tooltip} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
        <Bar dataKey="cost" name="Electric Cost ($)" fill="#3b82f6" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ─── rate info modal ──────────────────────────────────────────────────────────

function RateInfoModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      {/* backdrop */}
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" />

      {/* panel */}
      <div
        className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 max-w-sm w-full mx-4 z-10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
            <h3 className="text-sm font-bold text-slate-800">
              Why do my rates look unusual?
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 transition-colors flex-shrink-0 -mt-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 text-xs text-slate-600">

          {/* Solar installation */}
          <div className="flex gap-3">
            <span className="text-lg leading-none flex-shrink-0">☀️</span>
            <div>
              <p className="font-semibold text-slate-800 mb-0.5">Solar Installation</p>
              <p className="leading-relaxed">
                When solar panels were installed the billing structure changed.
                PG&amp;E now bills delivery and generation as separate line items,
                so the per-kWh rate shown here reflects only the <em>net delivered</em>{" "}
                cost — lower than a pure grid rate because solar offsets grid draw.
              </p>
            </div>
          </div>

          {/* Plan switch */}
          <div className="flex gap-3">
            <span className="text-lg leading-none flex-shrink-0">🔄</span>
            <div>
              <p className="font-semibold text-slate-800 mb-0.5">
                Rate Plan Switch — EV2A → Solar Billing Plan (SBP)
              </p>
              <p className="leading-relaxed">
                Pre-solar bills used the <strong>EV2A Home Charging</strong> plan
                (higher bundled delivery rate, ~$0.48–0.65/kWh peak). After solar,
                the account moved to the <strong>EELEC Solar Billing Plan</strong>
                (~$0.28–0.42/kWh peak). These are different products with different
                pricing structures — not directly comparable across the transition.
              </p>
            </div>
          </div>

          {/* Summer vs Winter */}
          <div className="flex gap-3">
            <span className="text-lg leading-none flex-shrink-0">🌡️</span>
            <div>
              <p className="font-semibold text-slate-800 mb-0.5">Summer vs Winter Rates</p>
              <p className="leading-relaxed">
                PG&amp;E uses seasonal pricing. Summer peak rates
                (Jun–Sep) are significantly higher than winter rates (Oct–May).
                This produces a natural wave pattern in the chart every year —
                it is expected behavior, not an anomaly.
              </p>
            </div>
          </div>

          <p className="text-[10px] text-slate-400 border-t border-slate-100 pt-3">
            Rates shown = PG&amp;E delivery + SVCE SBP E-ELEC generation,
            net of all applicable credits.
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── main export ──────────────────────────────────────────────────────────────

export default function ElectricitySection({ bills }: { bills: BillRecord[] }) {
  const [showRateInfo, setShowRateInfo] = useState(false);

  const sorted = useMemo(
    () => [...bills].sort((a, b) => a.billing_period.localeCompare(b.billing_period)),
    [bills]
  );

  const recent = sorted.slice(-12);
  const prior12 = sorted.slice(-24, -12);

  // Map of all bills for prior-year tooltip lookups
  const billMap = useMemo(
    () => new Map(bills.map((b) => [b.billing_period, b])),
    [bills]
  );

  const hasGranular = bills.some(
    (b) => b.electric_part_peak_usage != null || b.electric_off_peak_usage != null
  );
  const hasGranularRates = bills.some(
    (b) => b.electric_part_peak_rate != null || b.electric_off_peak_rate != null
  );

  // ── Y domains (visible window only) ─────────────────────────────────────────
  const usageMax = niceCeil(Math.max(...recent.map(totalElecKwh), 1) * 1.08, 100);
  const usageDomain: [number, number] = [0, usageMax];

  const recentRates = recent.flatMap((b) =>
    [b.electric_peak_rate, b.electric_part_peak_rate, b.electric_off_peak_rate, b.electric_non_peak_rate]
      .filter((v): v is number => v != null)
  );
  const rateMin = recentRates.length > 0 ? Math.floor(Math.min(...recentRates) * 0.95 * 100) / 100 : 0;
  const rateMax = recentRates.length > 0 ? Math.ceil(Math.max(...recentRates) * 1.05 * 100) / 100 : 1;
  const rateDomain: [number, number] = [rateMin, rateMax];

  const recentCosts = recent.map(computeElectricCost);
  const costMax = niceCeil(Math.max(...recentCosts, 1) * 1.08, 10);
  const costDomain: [number, number] = [0, costMax];

  // ── Info-card stats ──────────────────────────────────────────────────────────
  const currentYear = bills.length ? Math.max(...bills.map((b) => b.billing_year)) : new Date().getFullYear();
  const ytdBills = bills.filter((b) => b.billing_year === currentYear);
  const ytdMonths = new Set(ytdBills.map((b) => b.billing_month));
  const priorYtdBills = bills.filter(
    (b) => b.billing_year === currentYear - 1 && ytdMonths.has(b.billing_month)
  );

  // Usage
  const avg12Usage    = avgOf(recent.map(totalElecKwh));
  const avgP12Usage   = avgOf(prior12.map(totalElecKwh));
  const avg12UsagePct = avg12Usage != null && avgP12Usage != null ? pctDiff(avg12Usage, avgP12Usage) : null;
  const ytdUsageAvg   = avgOf(ytdBills.map(totalElecKwh));
  const priorYtdUsageAvg = avgOf(priorYtdBills.map(totalElecKwh));
  const ytdUsagePct   = ytdUsageAvg != null && priorYtdUsageAvg != null ? pctDiff(ytdUsageAvg, priorYtdUsageAvg) : null;
  const maxUsageBill  = recent.length ? recent.reduce((m, b) => totalElecKwh(b) > totalElecKwh(m) ? b : m) : null;
  const minUsageBill  = recent.length ? recent.reduce((m, b) => totalElecKwh(b) < totalElecKwh(m) ? b : m) : null;

  // Rates
  const totalRecentKwh  = recent.reduce((s, b) => s + totalElecKwh(b), 0);
  const totalRecentCost = recent.reduce((s, b) => s + computeElectricCost(b), 0);
  const weightedRate    = totalRecentKwh > 0 ? totalRecentCost / totalRecentKwh : null;
  const totalP12Kwh     = prior12.reduce((s, b) => s + totalElecKwh(b), 0);
  const totalP12Cost    = prior12.reduce((s, b) => s + computeElectricCost(b), 0);
  const priorWeightedRate = totalP12Kwh > 0 ? totalP12Cost / totalP12Kwh : null;
  const weightedRatePct = weightedRate != null && priorWeightedRate != null ? pctDiff(weightedRate, priorWeightedRate) : null;

  const peakRates    = recent.map((b) => b.electric_peak_rate).filter((v): v is number => v != null);
  const p12PeakRates = prior12.map((b) => b.electric_peak_rate).filter((v): v is number => v != null);
  const avgPeakRate  = avgOf(peakRates);
  const peakRatePct  = avgPeakRate != null && avgOf(p12PeakRates) != null ? pctDiff(avgPeakRate, avgOf(p12PeakRates)!) : null;

  const ppRates    = recent.map((b) => b.electric_part_peak_rate).filter((v): v is number => v != null);
  const p12PpRates = prior12.map((b) => b.electric_part_peak_rate).filter((v): v is number => v != null);
  const avgPpRate  = avgOf(ppRates);
  const ppRatePct  = avgPpRate != null && avgOf(p12PpRates) != null ? pctDiff(avgPpRate, avgOf(p12PpRates)!) : null;

  const opRates    = recent.map((b) => b.electric_off_peak_rate ?? b.electric_non_peak_rate).filter((v): v is number => v != null);
  const p12OpRates = prior12.map((b) => b.electric_off_peak_rate ?? b.electric_non_peak_rate).filter((v): v is number => v != null);
  const avgOpRate  = avgOf(opRates);
  const opRatePct  = avgOpRate != null && avgOf(p12OpRates) != null ? pctDiff(avgOpRate, avgOf(p12OpRates)!) : null;

  // Cost
  const avg12Cost    = avgOf(recentCosts);
  const avgP12Cost   = avgOf(prior12.map(computeElectricCost));
  const avg12CostPct = avg12Cost != null && avgP12Cost != null ? pctDiff(avg12Cost, avgP12Cost) : null;
  const ytdCostAvg   = avgOf(ytdBills.map(computeElectricCost));
  const priorYtdCostAvg = avgOf(priorYtdBills.map(computeElectricCost));
  const ytdCostPct   = ytdCostAvg != null && priorYtdCostAvg != null ? pctDiff(ytdCostAvg, priorYtdCostAvg) : null;
  const maxCostBill  = recent.length ? recent.reduce((m, b) => computeElectricCost(b) > computeElectricCost(m) ? b : m) : null;
  const minCostBill  = recent.length ? recent.reduce((m, b) => computeElectricCost(b) < computeElectricCost(m) ? b : m) : null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Zap className="w-4 h-4 text-blue-600" />
        <h2 className="text-sm font-bold text-slate-800">Electricity</h2>
        <span className="text-[11px] text-slate-400">{periodRange(recent)}</span>
        <span className="text-[10px] text-slate-300 ml-1">· hover a month to compare vs prior year</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">

        {/* ── Usage column ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
          <p className="text-sm font-semibold text-slate-700 mb-3">Usage (kWh)</p>
          <UsageChart bills={recent} billMap={billMap} yDomain={usageDomain} hasGranular={hasGranular} />
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <MiniStatCard
              label="12-Mo Avg"
              value={avg12Usage != null ? `${Math.round(avg12Usage).toLocaleString()} kWh` : "—"}
              pct={avg12UsagePct}
            />
            <MiniStatCard
              label={`${currentYear} YTD Avg`}
              value={ytdUsageAvg != null ? `${Math.round(ytdUsageAvg).toLocaleString()} kWh` : "—"}
              pct={ytdUsagePct}
            />
            {maxUsageBill && minUsageBill && (
              <MaxMinCard
                maxLabel={shortLabel(maxUsageBill.billing_period)}
                maxVal={`${Math.round(totalElecKwh(maxUsageBill)).toLocaleString()} kWh`}
                minLabel={shortLabel(minUsageBill.billing_period)}
                minVal={`${Math.round(totalElecKwh(minUsageBill)).toLocaleString()} kWh`}
              />
            )}
          </div>
        </div>

        {/* ── Rates column ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <p className="text-sm font-semibold text-slate-700">Rates ($/kWh)</p>
            <button
              onClick={() => setShowRateInfo(true)}
              className="text-slate-400 hover:text-blue-500 transition-colors"
              title="Why do my rates look unusual?"
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-slate-400 mb-3">SVCE generation + PG&E delivery combined</p>
          <RateChart bills={recent} billMap={billMap} yDomain={rateDomain} hasGranular={hasGranularRates} />
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <MiniStatCard
              label="Weighted Avg"
              value={weightedRate != null ? `$${weightedRate.toFixed(4)}/kWh` : "—"}
              pct={weightedRatePct}
            />
            <MiniStatCard
              label="Avg Peak"
              value={avgPeakRate != null ? `$${avgPeakRate.toFixed(4)}/kWh` : "—"}
              pct={peakRatePct}
            />
            <MiniStatCard
              label="Avg Part-Peak"
              value={avgPpRate != null ? `$${avgPpRate.toFixed(4)}/kWh` : "—"}
              pct={ppRatePct}
            />
            <MiniStatCard
              label={hasGranularRates ? "Avg Off-Peak" : "Avg Non-Peak"}
              value={avgOpRate != null ? `$${avgOpRate.toFixed(4)}/kWh` : "—"}
              pct={opRatePct}
            />
          </div>
        </div>

        {/* ── Cost column ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
          <p className="text-sm font-semibold text-slate-700 mb-3">Electric Cost ($)</p>
          <CostChart bills={recent} billMap={billMap} yDomain={costDomain} />
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <MiniStatCard
              label="12-Mo Avg"
              value={avg12Cost != null ? `$${avg12Cost.toFixed(2)}` : "—"}
              pct={avg12CostPct}
            />
            <MiniStatCard
              label={`${currentYear} YTD Avg`}
              value={ytdCostAvg != null ? `$${ytdCostAvg.toFixed(2)}` : "—"}
              pct={ytdCostPct}
            />
            {maxCostBill && minCostBill && (
              <MaxMinCard
                maxLabel={shortLabel(maxCostBill.billing_period)}
                maxVal={`$${computeElectricCost(maxCostBill).toFixed(0)}`}
                minLabel={shortLabel(minCostBill.billing_period)}
                minVal={`$${computeElectricCost(minCostBill).toFixed(0)}`}
              />
            )}
          </div>
        </div>

      </div>

      {showRateInfo && <RateInfoModal onClose={() => setShowRateInfo(false)} />}
    </div>
  );
}
