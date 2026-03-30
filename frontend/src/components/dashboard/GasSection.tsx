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
import { Flame, TrendingUp, TrendingDown } from "lucide-react";
import { BillRecord } from "@/lib/types";
import { computeGasCost } from "@/lib/utils";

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
  if (!bills.length) return "";
  const fmt = (p: string) => {
    const [y, m] = p.split("-");
    return new Date(+y, +m - 1).toLocaleString("en-US", { month: "short", year: "numeric" });
  };
  return `${fmt(bills[0].billing_period)} – ${fmt(bills[bills.length - 1].billing_period)}`;
}

function totalGasTherms(b: BillRecord): number {
  if (b.gas_tier1_usage != null || b.gas_tier2_usage != null) {
    return (b.gas_tier1_usage ?? 0) + (b.gas_tier2_usage ?? 0);
  }
  return b.gas_usage ?? 0;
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

function MiniStatCard({ label, value, pct }: { label: string; value: string; pct?: number | null }) {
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

function MaxMinCard({ maxLabel, maxVal, minLabel, minVal }: {
  maxLabel: string; maxVal: string; minLabel: string; minVal: string;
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
    const hasTier = b.gas_tier1_usage != null || b.gas_tier2_usage != null;
    const tier1 = hasTier ? (b.gas_tier1_usage ?? 0) : (b.gas_usage ?? 0);
    const tier2 = hasTier ? (b.gas_tier2_usage ?? 0) : 0;
    return { period: shortLabel(b.billing_period), rawPeriod: b.billing_period, tier1, tier2, total: tier1 + tier2 };
  });
}

function buildRateData(bills: BillRecord[]) {
  return bills.map((b) => ({
    period: shortLabel(b.billing_period),
    rawPeriod: b.billing_period,
    tier1: b.gas_tier1_rate ?? b.gas_rate ?? null,
    tier2: b.gas_tier2_rate ?? null,
  }));
}

function buildCostData(bills: BillRecord[]) {
  return bills.map((b) => ({
    period: shortLabel(b.billing_period),
    rawPeriod: b.billing_period,
    cost: parseFloat(computeGasCost(b).toFixed(2)),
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RCTooltipProps = any;

// ─── chart components ─────────────────────────────────────────────────────────

function UsageChart({ bills, billMap, yDomain, hasGranular }: {
  bills: BillRecord[];
  billMap: Map<string, BillRecord>;
  yDomain: [number, number];
  hasGranular: boolean;
}) {
  const data = useMemo(() => buildUsageData(bills), [bills]);

  const tooltip = useCallback(({ active, payload }: RCTooltipProps) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as ReturnType<typeof buildUsageData>[number];
    const py = billMap.get(priorYearPeriod(d.rawPeriod));
    const pyHasTier = py && (py.gas_tier1_usage != null || py.gas_tier2_usage != null);
    const pyTier1 = py ? (pyHasTier ? (py.gas_tier1_usage ?? 0) : (py.gas_usage ?? 0)) : null;
    const pyTier2 = py && pyHasTier ? (py.gas_tier2_usage ?? 0) : null;
    const pyTotal = py ? totalGasTherms(py) : null;
    const rows: TooltipRow[] = [];
    if (hasGranular) {
      rows.push({ label: "Tier 1 therms", current: d.tier1.toLocaleString(), prior: pyTier1 != null ? pyTier1.toLocaleString() : null, pct: pyTier1 != null ? pctDiff(d.tier1, pyTier1) : null });
      rows.push({ label: "Tier 2 therms", current: d.tier2.toLocaleString(), prior: pyTier2 != null ? pyTier2.toLocaleString() : null, pct: pyTier2 != null ? pctDiff(d.tier2, pyTier2) : null });
    }
    rows.push({ label: "Total therms", current: d.total.toLocaleString(), prior: pyTotal != null ? pyTotal.toLocaleString() : null, pct: pyTotal != null ? pctDiff(d.total, pyTotal) : null });
    return <TooltipCard period={d.rawPeriod} rows={rows} />;
  }, [billMap, hasGranular]);

  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <ComposedChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="period" {...xAxisProps} />
        <YAxis tick={{ fontSize: 10 }} domain={yDomain} width={38} />
        <Tooltip content={tooltip} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
        <Bar dataKey="tier1" name={hasGranular ? "Tier 1 therms" : "Therms"} stackId="g" fill="#fb923c" />
        {hasGranular && <Bar dataKey="tier2" name="Tier 2 therms" stackId="g" fill="#ef4444" />}
        <Line type="monotone" dataKey="total" name="Total therms" stroke="#c2410c" strokeWidth={2} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function RateChart({ bills, billMap, yDomain, hasGranular }: {
  bills: BillRecord[];
  billMap: Map<string, BillRecord>;
  yDomain: [number, number];
  hasGranular: boolean;
}) {
  const data = useMemo(() => buildRateData(bills), [bills]);

  const tooltip = useCallback(({ active, payload }: RCTooltipProps) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as ReturnType<typeof buildRateData>[number];
    const py = billMap.get(priorYearPeriod(d.rawPeriod));
    const pyT1 = py?.gas_tier1_rate ?? py?.gas_rate ?? null;
    const pyT2 = py?.gas_tier2_rate ?? null;
    const rows: TooltipRow[] = [
      { label: "Tier 1 $/therm", current: d.tier1 != null ? `$${d.tier1.toFixed(4)}` : "—", prior: pyT1 != null ? `$${pyT1.toFixed(4)}` : null, pct: d.tier1 != null && pyT1 != null ? pctDiff(d.tier1, pyT1) : null },
    ];
    if (hasGranular) {
      rows.push({ label: "Tier 2 $/therm", current: d.tier2 != null ? `$${d.tier2.toFixed(4)}` : "—", prior: pyT2 != null ? `$${pyT2.toFixed(4)}` : null, pct: d.tier2 != null && pyT2 != null ? pctDiff(d.tier2, pyT2) : null });
    }
    return <TooltipCard period={d.rawPeriod} rows={rows} />;
  }, [billMap, hasGranular]);

  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <LineChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="period" {...xAxisProps} />
        <YAxis tick={{ fontSize: 10 }} domain={yDomain} tickFormatter={(v) => `$${Number(v).toFixed(2)}`} width={42} />
        <Tooltip content={tooltip} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
        <Line type="monotone" dataKey="tier1" name={hasGranular ? "Tier 1 $/therm" : "$/therm"} stroke="#16a34a" strokeWidth={2} dot={{ r: 2 }} connectNulls />
        {hasGranular && <Line type="monotone" dataKey="tier2" name="Tier 2 $/therm" stroke="#dc2626" strokeWidth={2} dot={{ r: 2 }} connectNulls />}
      </LineChart>
    </ResponsiveContainer>
  );
}

function CostChart({ bills, billMap, yDomain }: {
  bills: BillRecord[];
  billMap: Map<string, BillRecord>;
  yDomain: [number, number];
}) {
  const data = useMemo(() => buildCostData(bills), [bills]);

  const tooltip = useCallback(({ active, payload }: RCTooltipProps) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as ReturnType<typeof buildCostData>[number];
    const py = billMap.get(priorYearPeriod(d.rawPeriod));
    const priorCost = py ? computeGasCost(py) : null;
    const rows: TooltipRow[] = [
      { label: "Gas Cost", current: `$${d.cost.toFixed(2)}`, prior: priorCost != null ? `$${priorCost.toFixed(2)}` : null, pct: priorCost != null ? pctDiff(d.cost, priorCost) : null },
    ];
    return <TooltipCard period={d.rawPeriod} rows={rows} />;
  }, [billMap]);

  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <ComposedChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="period" {...xAxisProps} />
        <YAxis tick={{ fontSize: 10 }} domain={yDomain} tickFormatter={(v) => `$${v}`} width={40} />
        <Tooltip content={tooltip} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
        <Bar dataKey="cost" name="Gas Cost ($)" fill="#f97316" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ─── main export ──────────────────────────────────────────────────────────────

export default function GasSection({ bills }: { bills: BillRecord[] }) {
  // Only use bills that have gas data
  const gasBills = useMemo(
    () => bills.filter((b) => totalGasTherms(b) > 0),
    [bills]
  );

  const sorted = useMemo(
    () => [...gasBills].sort((a, b) => a.billing_period.localeCompare(b.billing_period)),
    [gasBills]
  );

  const recent  = sorted.slice(-12);
  const prior12 = sorted.slice(-24, -12);

  // All bills keyed by period for prior-year tooltip lookups
  const billMap = useMemo(
    () => new Map(bills.map((b) => [b.billing_period, b])),
    [bills]
  );

  const hasGranular      = gasBills.some((b) => b.gas_tier1_usage != null || b.gas_tier2_usage != null);
  const hasGranularRates = gasBills.some((b) => b.gas_tier1_rate  != null || b.gas_tier2_rate  != null);

  // ── Y domains ───────────────────────────────────────────────────────────────
  const usageMax    = niceCeil(Math.max(...recent.map(totalGasTherms), 1) * 1.08, 10);
  const usageDomain: [number, number] = [0, usageMax];

  const recentRates = recent.flatMap((b) =>
    [b.gas_tier1_rate ?? b.gas_rate, b.gas_tier2_rate].filter((v): v is number => v != null)
  );
  const rateMin = recentRates.length > 0 ? Math.floor(Math.min(...recentRates) * 0.9  * 100) / 100 : 0;
  const rateMax = recentRates.length > 0 ? Math.ceil (Math.max(...recentRates) * 1.1  * 100) / 100 : 4;
  const rateDomain: [number, number] = [rateMin, rateMax];

  const recentCosts = recent.map(computeGasCost);
  const costMax     = niceCeil(Math.max(...recentCosts, 1) * 1.08, 10);
  const costDomain: [number, number] = [0, costMax];

  // ── Info-card stats ──────────────────────────────────────────────────────────
  const currentYear = gasBills.length
    ? Math.max(...gasBills.map((b) => b.billing_year))
    : new Date().getFullYear();

  const ytdBills      = gasBills.filter((b) => b.billing_year === currentYear);
  const ytdMonths     = new Set(ytdBills.map((b) => b.billing_month));
  const priorYtdBills = gasBills.filter(
    (b) => b.billing_year === currentYear - 1 && ytdMonths.has(b.billing_month)
  );

  // Usage
  const avg12Usage       = avgOf(recent.map(totalGasTherms));
  const avgP12Usage      = avgOf(prior12.map(totalGasTherms));
  const avg12UsagePct    = avg12Usage != null && avgP12Usage != null ? pctDiff(avg12Usage, avgP12Usage) : null;
  const ytdUsageAvg      = avgOf(ytdBills.map(totalGasTherms));
  const priorYtdUsageAvg = avgOf(priorYtdBills.map(totalGasTherms));
  const ytdUsagePct      = ytdUsageAvg != null && priorYtdUsageAvg != null ? pctDiff(ytdUsageAvg, priorYtdUsageAvg) : null;
  const maxUsageBill     = recent.length ? recent.reduce((m, b) => totalGasTherms(b) > totalGasTherms(m) ? b : m) : null;
  const minUsageBill     = recent.length ? recent.reduce((m, b) => totalGasTherms(b) < totalGasTherms(m) ? b : m) : null;

  // Rates
  const totRecentTherms  = recent.reduce((s, b) => s + totalGasTherms(b), 0);
  const totRecentCost    = recent.reduce((s, b) => s + computeGasCost(b), 0);
  const weightedRate     = totRecentTherms > 0 ? totRecentCost / totRecentTherms : null;
  const totP12Therms     = prior12.reduce((s, b) => s + totalGasTherms(b), 0);
  const totP12Cost       = prior12.reduce((s, b) => s + computeGasCost(b), 0);
  const priorWeightedRate = totP12Therms > 0 ? totP12Cost / totP12Therms : null;
  const weightedRatePct  = weightedRate != null && priorWeightedRate != null ? pctDiff(weightedRate, priorWeightedRate) : null;

  const t1Rates    = recent.map((b) => b.gas_tier1_rate ?? b.gas_rate).filter((v): v is number => v != null);
  const p12T1Rates = prior12.map((b) => b.gas_tier1_rate ?? b.gas_rate).filter((v): v is number => v != null);
  const avgT1Rate  = avgOf(t1Rates);
  const avgP12T1   = avgOf(p12T1Rates);
  const t1RatePct  = avgT1Rate != null && avgP12T1 != null ? pctDiff(avgT1Rate, avgP12T1) : null;

  const t2Rates    = recent.map((b) => b.gas_tier2_rate).filter((v): v is number => v != null);
  const p12T2Rates = prior12.map((b) => b.gas_tier2_rate).filter((v): v is number => v != null);
  const avgT2Rate  = avgOf(t2Rates);
  const avgP12T2   = avgOf(p12T2Rates);
  const t2RatePct  = avgT2Rate != null && avgP12T2 != null ? pctDiff(avgT2Rate, avgP12T2) : null;

  const pppVals    = recent.map((b) => b.gas_ppp_surcharge).filter((v): v is number => v != null);
  const p12PppVals = prior12.map((b) => b.gas_ppp_surcharge).filter((v): v is number => v != null);
  const avgPpp     = avgOf(pppVals);
  const avgP12Ppp  = avgOf(p12PppVals);
  const pppPct     = avgPpp != null && avgP12Ppp != null ? pctDiff(avgPpp, avgP12Ppp) : null;

  // Cost
  const avg12Cost       = avgOf(recentCosts);
  const avgP12Cost      = avgOf(prior12.map(computeGasCost));
  const avg12CostPct    = avg12Cost != null && avgP12Cost != null ? pctDiff(avg12Cost, avgP12Cost) : null;
  const ytdCostAvg      = avgOf(ytdBills.map(computeGasCost));
  const priorYtdCostAvg = avgOf(priorYtdBills.map(computeGasCost));
  const ytdCostPct      = ytdCostAvg != null && priorYtdCostAvg != null ? pctDiff(ytdCostAvg, priorYtdCostAvg) : null;
  const maxCostBill     = recent.length ? recent.reduce((m, b) => computeGasCost(b) > computeGasCost(m) ? b : m) : null;
  const minCostBill     = recent.length ? recent.reduce((m, b) => computeGasCost(b) < computeGasCost(m) ? b : m) : null;

  if (!recent.length) return null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Flame className="w-4 h-4 text-orange-500" />
        <h2 className="text-sm font-bold text-slate-800">Gas</h2>
        <span className="text-[11px] text-slate-400">{periodRange(recent)}</span>
        <span className="text-[10px] text-slate-300 ml-1">· hover a month to compare vs prior year</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">

        {/* ── Usage column ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
          <p className="text-sm font-semibold text-slate-700 mb-3">Usage (therms)</p>
          <UsageChart bills={recent} billMap={billMap} yDomain={usageDomain} hasGranular={hasGranular} />
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <MiniStatCard
              label="12-Mo Avg"
              value={avg12Usage != null ? `${avg12Usage.toFixed(1)} therms` : "—"}
              pct={avg12UsagePct}
            />
            <MiniStatCard
              label={`${currentYear} YTD Avg`}
              value={ytdUsageAvg != null ? `${ytdUsageAvg.toFixed(1)} therms` : "—"}
              pct={ytdUsagePct}
            />
            {maxUsageBill && minUsageBill && (
              <MaxMinCard
                maxLabel={shortLabel(maxUsageBill.billing_period)}
                maxVal={`${totalGasTherms(maxUsageBill).toFixed(1)} therms`}
                minLabel={shortLabel(minUsageBill.billing_period)}
                minVal={`${totalGasTherms(minUsageBill).toFixed(1)} therms`}
              />
            )}
          </div>
        </div>

        {/* ── Rates column ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
          <p className="text-sm font-semibold text-slate-700 mb-3">Rates ($/therm)</p>
          <RateChart bills={recent} billMap={billMap} yDomain={rateDomain} hasGranular={hasGranularRates} />
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <MiniStatCard
              label="Weighted Avg"
              value={weightedRate != null ? `$${weightedRate.toFixed(4)}/therm` : "—"}
              pct={weightedRatePct}
            />
            <MiniStatCard
              label="Avg Tier 1"
              value={avgT1Rate != null ? `$${avgT1Rate.toFixed(4)}/therm` : "—"}
              pct={t1RatePct}
            />
            <MiniStatCard
              label="Avg Tier 2"
              value={avgT2Rate != null ? `$${avgT2Rate.toFixed(4)}/therm` : "—"}
              pct={t2RatePct}
            />
            <MiniStatCard
              label="Avg Surcharge"
              value={avgPpp != null ? `$${avgPpp.toFixed(2)}/mo` : "—"}
              pct={pppPct}
            />
          </div>
        </div>

        {/* ── Cost column ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
          <p className="text-sm font-semibold text-slate-700 mb-3">Gas Cost ($)</p>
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
                maxVal={`$${computeGasCost(maxCostBill).toFixed(0)}`}
                minLabel={shortLabel(minCostBill.billing_period)}
                minVal={`$${computeGasCost(minCostBill).toFixed(0)}`}
              />
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
