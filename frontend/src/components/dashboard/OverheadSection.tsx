"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { Landmark, ChevronDown, ChevronRight, Check, X, Pencil } from "lucide-react";
import { BillRecord } from "@/lib/types";
import { formatPeriod } from "@/lib/utils";
import { classifyOverheadItems, setOverheadCategory } from "@/lib/api";

const CHART_H = 240;

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// Fixed colors for category badges in the detail table
const CATEGORY_COLORS: Record<string, string> = {
  "Taxes": "#f97316",
  "Surcharges": "#ef4444",
  "Gas Surcharges": "#dc2626",
  "Delivery Charges": "#3b82f6",
  "Transmission": "#6366f1",
  "Generation": "#10b981",
  "Climate Credits": "#22d3ee",
  "Credits & Adjustments": "#a3e635",
  "Program Charges": "#8b5cf6",
  "Franchise Fees": "#f59e0b",
  "Non-Bypassable Charges": "#ec4899",
  "Adjustments": "#94a3b8",
  "Uncategorized": "#cbd5e1",
};

const KNOWN_CATEGORIES = Object.keys(CATEGORY_COLORS).filter(k => k !== "Uncategorized");

function categoryColor(cat: string, idx: number): string {
  return CATEGORY_COLORS[cat] ?? `hsl(${(idx * 47) % 360}, 60%, 55%)`;
}

// Stable per-item-name color via string hash — keeps bars consistent across re-renders
function itemColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return `hsl(${h % 360}, 55%, 52%)`;
}

// ─── Group definitions ────────────────────────────────────────────────────────

type GroupKey = "gas_tax" | "electric_tax" | "svce" | "surcharges";

const GROUP_CONFIG: Record<GroupKey, { label: string; subtitle: string; accent: string }> = {
  gas_tax: {
    label: "Gas Utility Tax & Fees",
    subtitle: "Utility users tax, gas surcharges & PPP",
    accent: "#f97316",
  },
  electric_tax: {
    label: "Electric Utility Tax & Fees",
    subtitle: "Electric UUT & energy commission surcharge",
    accent: "#3b82f6",
  },
  svce: {
    label: "SVCE Generation Charges",
    subtitle: "Silicon Valley Clean Energy generation fees",
    accent: "#10b981",
  },
  surcharges: {
    label: "Surcharges & Program Fees",
    subtitle: "PCIA, wildfire, nuclear, transmission & more",
    accent: "#8b5cf6",
  },
};

/**
 * Classify an overhead line item into one of the 4 display groups.
 * Returns null for credits / uncategorized (excluded from charts).
 */
function getItemGroup(itemName: string, category: string | null): GroupKey | null {
  const cat = category ?? "";
  const nameLower = itemName.toLowerCase();
  if (cat === "Gas Surcharges") return "gas_tax";
  if (cat === "Taxes") return nameLower.includes("gas") ? "gas_tax" : "electric_tax";
  if (cat === "Generation") return "svce";
  if (
    ["Surcharges", "Non-Bypassable Charges", "Program Charges", "Franchise Fees",
      "Transmission", "Delivery Charges", "Adjustments"].includes(cat)
  ) return "surcharges";
  return null; // Credits & Adjustments, Climate Credits, Uncategorized → detail table only
}

function shortLabel(period: string): string {
  const [y, m] = period.split("-");
  return new Date(+y, +m - 1).toLocaleString("en-US", { month: "short" }) + ` '${y.slice(2)}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RCTooltipProps = any;

// ─── Component ────────────────────────────────────────────────────────────────

interface Props {
  bills: BillRecord[];
}

export default function OverheadSection({ bills }: Props) {
  const [categories, setCategories] = useState<Record<string, string | null>>({});
  const [showDetails, setShowDetails] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(
    () => [...bills].sort((a, b) => a.billing_period.localeCompare(b.billing_period)),
    [bills]
  );

  const recent = useMemo(() => sorted.slice(-12), [sorted]);

  const allItemNames = useMemo(
    () => Array.from(new Set(sorted.flatMap(b => Object.keys(b.overhead_details ?? {})))),
    [sorted]
  );

  const loadCategories = useCallback(async () => {
    if (!allItemNames.length) return;
    try {
      const result = await classifyOverheadItems(allItemNames);
      setCategories(result);
    } catch {
      // show Uncategorized for all
    }
  }, [allItemNames]);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  useEffect(() => {
    if (editingIdx !== null) inputRef.current?.focus();
  }, [editingIdx]);

  const handleSave = async (item_name: string, category: string) => {
    const trimmed = category.trim();
    if (!trimmed) return;
    setEditingIdx(null);
    setCategories(prev => ({ ...prev, [item_name]: trimmed }));
    try {
      await setOverheadCategory(item_name, trimmed);
      const updated = await classifyOverheadItems(allItemNames);
      setCategories(updated);
    } catch {
      // keep optimistic update
    }
  };

  // ── Group items by category ──────────────────────────────────────────────────
  const groupItems = useMemo(() => {
    const groups: Record<GroupKey, string[]> = {
      gas_tax: [], electric_tax: [], svce: [], surcharges: [],
    };
    for (const name of allItemNames) {
      const g = getItemGroup(name, categories[name] ?? null);
      if (g) groups[g].push(name);
    }
    return groups;
  }, [allItemNames, categories]);

  // ── Chart data per group (last 12 months) ────────────────────────────────────
  const buildGroupData = useCallback((group: GroupKey) => {
    const items = groupItems[group];
    return recent.map(b => {
      const row: Record<string, number | string> = {
        period: shortLabel(b.billing_period),
        rawPeriod: b.billing_period,
      };
      let total = 0;
      for (const item of items) {
        const amt = ((b.overhead_details ?? {})[item] ?? 0) as number;
        row[item] = parseFloat(amt.toFixed(2));
        total += amt;
      }
      row.Total = parseFloat(total.toFixed(2));
      return row;
    });
  }, [recent, groupItems]);

  const groupData = useMemo(() => ({
    gas_tax: buildGroupData("gas_tax"),
    electric_tax: buildGroupData("electric_tax"),
    svce: buildGroupData("svce"),
    surcharges: buildGroupData("surcharges"),
  }), [buildGroupData]);

  // ── Summary stats per group ──────────────────────────────────────────────────
  const groupStats = useMemo(() => {
    const out = {} as Record<GroupKey, {
      avg: number; total12: number; maxPeriod: string | null; maxVal: number;
    }>;
    for (const key of Object.keys(GROUP_CONFIG) as GroupKey[]) {
      const data = groupData[key];
      const totals = data.map(d => d.Total as number);
      const sum = totals.reduce((a, b) => a + b, 0);
      const avg = totals.length ? sum / totals.length : 0;
      const maxVal = totals.length ? Math.max(...totals) : 0;
      const maxIdx = totals.indexOf(maxVal);
      out[key] = {
        avg,
        total12: sum,
        maxPeriod: maxIdx >= 0 && maxVal > 0 ? (data[maxIdx].period as string) : null,
        maxVal,
      };
    }
    return out;
  }, [groupData]);

  // ── Custom tooltips ──────────────────────────────────────────────────────────
  const makeTooltip = useCallback((group: GroupKey) => {
    const items = groupItems[group];
    return function GroupTooltip({ active, payload }: RCTooltipProps) {
      if (!active || !payload?.length) return null;
      const d = payload[0].payload as Record<string, number | string>;
      return (
        <div className="bg-white border border-slate-200 rounded-lg shadow-lg p-2.5 text-xs min-w-[170px]">
          <div className="font-semibold text-slate-800 mb-1.5">{d.period}</div>
          {items.map(item => {
            const val = d[item] as number;
            if (!val) return null;
            return (
              <div key={item} className="flex justify-between gap-3 text-slate-600 py-0.5">
                <span className="truncate max-w-[120px]">{item}</span>
                <span className="font-mono text-slate-800">${val.toFixed(2)}</span>
              </div>
            );
          })}
          <div className="border-t border-slate-100 mt-1.5 pt-1.5 flex justify-between font-semibold text-slate-800">
            <span>Total</span>
            <span className="font-mono">${(d.Total as number).toFixed(2)}</span>
          </div>
        </div>
      );
    };
  }, [groupItems]);

  const tooltips = useMemo(() => ({
    gas_tax: makeTooltip("gas_tax"),
    electric_tax: makeTooltip("electric_tax"),
    svce: makeTooltip("svce"),
    surcharges: makeTooltip("surcharges"),
  }), [makeTooltip]);

  // ── Period range label ───────────────────────────────────────────────────────
  const periodRange = useMemo(() => {
    if (!recent.length) return "";
    const fmt = (p: string) => {
      const [y, m] = p.split("-");
      return new Date(+y, +m - 1).toLocaleString("en-US", { month: "short", year: "numeric" });
    };
    return `${fmt(recent[0].billing_period)} – ${fmt(recent[recent.length - 1].billing_period)}`;
  }, [recent]);

  // ── Detail table data ────────────────────────────────────────────────────────
  const tableRows = useMemo(
    () =>
      sorted
        .flatMap(b =>
          Object.entries(b.overhead_details ?? {}).map(([item_name, amount]) => ({
            item_name,
            billing_period: b.billing_period,
            amount: amount as number,
            category: categories[item_name] ?? null,
          }))
        )
        .sort((a, b) => b.billing_period.localeCompare(a.billing_period)),
    [sorted, categories]
  );

  const availableYears = useMemo(
    () => Array.from(new Set(tableRows.map(r => r.billing_period.slice(0, 4)))).sort().reverse(),
    [tableRows]
  );

  const availableMonths = useMemo(() => {
    const source = filterYear
      ? tableRows.filter(r => r.billing_period.slice(0, 4) === filterYear)
      : tableRows;
    return Array.from(new Set(source.map(r => r.billing_period.slice(5, 7)))).sort();
  }, [tableRows, filterYear]);

  const filteredRows = useMemo(
    () => tableRows.filter(r => {
      if (filterYear && r.billing_period.slice(0, 4) !== filterYear) return false;
      if (filterMonth && r.billing_period.slice(5, 7) !== filterMonth) return false;
      return true;
    }),
    [tableRows, filterYear, filterMonth]
  );

  const isFiltered = filterYear !== "" || filterMonth !== "";

  const activeCategories = useMemo(
    () => Array.from(new Set(allItemNames.map(n => categories[n] ?? "Uncategorized"))).sort(),
    [allItemNames, categories]
  );

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-3">

      {/* Section header */}
      <div className="flex items-center gap-2">
        <Landmark className="w-4 h-4 text-slate-600" />
        <h2 className="text-base font-bold text-slate-800">Utility Taxes &amp; Fees</h2>
        {periodRange && (
          <span className="text-xs text-slate-400 font-normal ml-1">· {periodRange}</span>
        )}
      </div>

      {/* 4 charts — 2×2 grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {(Object.keys(GROUP_CONFIG) as GroupKey[]).map(group => {
          const cfg = GROUP_CONFIG[group];
          const data = groupData[group];
          const items = groupItems[group];
          const stats = groupStats[group];
          const CustomTooltip = tooltips[group];

          return (
            <div key={group} className="bg-white rounded-xl border border-slate-200 p-3">
              {/* Chart header */}
              <div className="mb-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700">{cfg.label}</h3>
                  <span className="text-[10px] font-bold" style={{ color: cfg.accent }}>
                    avg ${stats.avg.toFixed(2)}/mo
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5">{cfg.subtitle}</p>
              </div>

              {items.length === 0 ? (
                <div className="flex items-center justify-center h-[200px] text-xs text-slate-300">
                  No items classified here
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <ComposedChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="period" tick={{ fontSize: 9 }} />
                    <YAxis tick={{ fontSize: 9 }} tickFormatter={v => `$${v}`} />
                    <Tooltip content={CustomTooltip} />
                    <Legend iconSize={7} wrapperStyle={{ fontSize: 9 }} />
                    {items.map(item => (
                      <Bar
                        key={item}
                        dataKey={item}
                        stackId="stack"
                        fill={itemColor(item)}
                        maxBarSize={28}
                      />
                    ))}
                    <Line
                      type="monotone"
                      dataKey="Total"
                      stroke="#0f172a"
                      strokeWidth={1.5}
                      dot={false}
                      strokeDasharray="4 2"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}

              {/* Mini stat row */}
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                <div className="bg-slate-50 rounded-lg px-2 py-1.5 text-center">
                  <div className="text-[9px] text-slate-400 uppercase tracking-wide">12-Mo Avg</div>
                  <div className="text-xs font-bold text-slate-800 mt-0.5">${stats.avg.toFixed(2)}</div>
                </div>
                <div className="bg-slate-50 rounded-lg px-2 py-1.5 text-center">
                  <div className="text-[9px] text-slate-400 uppercase tracking-wide">12-Mo Total</div>
                  <div className="text-xs font-bold text-slate-800 mt-0.5">${stats.total12.toFixed(2)}</div>
                </div>
                <div className="bg-slate-50 rounded-lg px-2 py-1.5 text-center">
                  <div className="text-[9px] text-slate-400 uppercase tracking-wide">Highest</div>
                  <div className="text-xs font-bold text-slate-800 mt-0.5">
                    {stats.maxPeriod ? `$${stats.maxVal.toFixed(2)}` : "—"}
                  </div>
                  {stats.maxPeriod && (
                    <div className="text-[9px] text-slate-400">{stats.maxPeriod}</div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible detail table */}
      <div className="bg-white rounded-xl border border-slate-200 p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-700">All Overhead Line Items</h3>
          <button
            onClick={() => setShowDetails(v => !v)}
            className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 transition-colors"
          >
            {showDetails ? (
              <><ChevronDown className="w-3.5 h-3.5" />Hide</>
            ) : (
              <><ChevronRight className="w-3.5 h-3.5" />Show details</>
            )}
          </button>
        </div>

        {showDetails && (
          <div className="mt-3">
            {/* Filter bar */}
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <select
                value={filterYear}
                onChange={e => { setFilterYear(e.target.value); setFilterMonth(""); }}
                className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-700 outline-none focus:ring-1 focus:ring-blue-300"
              >
                <option value="">All years</option>
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>

              <select
                value={filterMonth}
                onChange={e => setFilterMonth(e.target.value)}
                className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-700 outline-none focus:ring-1 focus:ring-blue-300"
              >
                <option value="">All months</option>
                {availableMonths.map(m => (
                  <option key={m} value={m}>{MONTH_NAMES[parseInt(m, 10) - 1]}</option>
                ))}
              </select>

              {isFiltered && (
                <button
                  onClick={() => { setFilterYear(""); setFilterMonth(""); }}
                  className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Clear
                </button>
              )}

              <span className="text-xs text-slate-400 ml-auto">
                {isFiltered
                  ? `${filteredRows.length} of ${tableRows.length} items`
                  : `${tableRows.length} items`}
                {" · "}click category to edit
              </span>
            </div>

            <div className="overflow-auto max-h-[480px] rounded-lg border border-slate-100">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 z-10">
                  <tr>
                    <th className="text-left px-3 py-2 text-slate-600 font-semibold border-b border-slate-200">Name</th>
                    <th className="text-left px-3 py-2 text-slate-600 font-semibold border-b border-slate-200 whitespace-nowrap">Month</th>
                    <th className="text-right px-3 py-2 text-slate-600 font-semibold border-b border-slate-200 whitespace-nowrap">Amount</th>
                    <th className="text-left px-3 py-2 text-slate-600 font-semibold border-b border-slate-200">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row, idx) => (
                    <tr
                      key={`${row.billing_period}-${row.item_name}-${idx}`}
                      className="hover:bg-slate-50 border-b border-slate-50 last:border-0"
                    >
                      <td className="px-3 py-1.5 text-slate-700 max-w-[260px]">{row.item_name}</td>
                      <td className="px-3 py-1.5 text-slate-500 whitespace-nowrap">
                        {formatPeriod(row.billing_period)}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right whitespace-nowrap font-mono ${
                          row.amount < 0 ? "text-green-700" : "text-slate-700"
                        }`}
                      >
                        {row.amount < 0 ? "-" : ""}${Math.abs(row.amount).toFixed(2)}
                      </td>
                      <td className="px-3 py-1.5">
                        {editingIdx === idx ? (
                          <div className="flex items-center gap-1">
                            <input
                              ref={inputRef}
                              className="border border-blue-400 rounded px-1.5 py-0.5 text-xs w-44 outline-none focus:ring-1 focus:ring-blue-300"
                              value={editValue}
                              list="category-datalist"
                              onChange={e => setEditValue(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === "Enter") handleSave(row.item_name, editValue);
                                if (e.key === "Escape") setEditingIdx(null);
                              }}
                            />
                            <button
                              onClick={() => handleSave(row.item_name, editValue)}
                              className="text-green-600 hover:text-green-800 flex-shrink-0"
                              title="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingIdx(null)}
                              className="text-slate-400 hover:text-slate-600 flex-shrink-0"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => { setEditingIdx(idx); setEditValue(row.category ?? ""); }}
                            className="flex items-center gap-1.5 group w-full"
                          >
                            {row.category ? (
                              <span
                                className="px-2 py-0.5 rounded-full text-white text-[10px] font-medium leading-none"
                                style={{
                                  backgroundColor: categoryColor(
                                    row.category,
                                    activeCategories.indexOf(row.category)
                                  ),
                                }}
                              >
                                {row.category}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">Uncategorized</span>
                            )}
                            <Pencil className="w-3 h-3 text-slate-300 group-hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <datalist id="category-datalist">
              {Array.from(
                new Set([
                  ...KNOWN_CATEGORIES,
                  ...Object.values(categories).filter((v): v is string => !!v),
                ])
              ).map(c => <option key={c} value={c} />)}
            </datalist>
          </div>
        )}
      </div>
    </div>
  );
}
