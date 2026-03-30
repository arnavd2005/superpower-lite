"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { ChevronDown, ChevronRight, Check, X, Pencil } from "lucide-react";
import { BillRecord } from "@/lib/types";
import { formatPeriod } from "@/lib/utils";
import { classifyOverheadItems, setOverheadCategory } from "@/lib/api";

interface Props {
  bills: BillRecord[];
}

// Fixed colors for well-known categories; dynamic hsl for unknowns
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

// All known category names for autocomplete
const KNOWN_CATEGORIES = Object.keys(CATEGORY_COLORS).filter(
  (k) => k !== "Uncategorized"
);

function categoryColor(cat: string, dynamicIndex: number): string {
  if (CATEGORY_COLORS[cat]) return CATEGORY_COLORS[cat];
  return `hsl(${(dynamicIndex * 47) % 360}, 60%, 55%)`;
}

export default function OverheadChart({ bills }: Props) {
  const [showDetails, setShowDetails] = useState(false);
  const [categories, setCategories] = useState<Record<string, string | null>>({});
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [filterYear, setFilterYear] = useState<string>("");
  const [filterMonth, setFilterMonth] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const MONTH_NAMES = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];

  const sorted = useMemo(
    () => [...bills].sort((a, b) => a.billing_period.localeCompare(b.billing_period)),
    [bills]
  );

  const allItemNames = useMemo(
    () =>
      Array.from(
        new Set(sorted.flatMap((b) => Object.keys(b.overhead_details ?? {})))
      ),
    [sorted]
  );

  const loadCategories = useCallback(async () => {
    if (allItemNames.length === 0) return;
    try {
      const result = await classifyOverheadItems(allItemNames);
      setCategories(result);
    } catch {
      // ignore — show Uncategorized for all
    }
  }, [allItemNames]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    if (editingIdx !== null) inputRef.current?.focus();
  }, [editingIdx]);

  const handleSave = async (item_name: string, category: string) => {
    const trimmed = category.trim();
    if (!trimmed) return;
    setEditingIdx(null);
    // Optimistic update for all rows with this item_name
    setCategories((prev) => ({ ...prev, [item_name]: trimmed }));
    try {
      await setOverheadCategory(item_name, trimmed);
      // Re-classify so similar items get auto-categorized
      const updated = await classifyOverheadItems(allItemNames);
      setCategories(updated);
    } catch {
      // keep optimistic update
    }
  };

  // ── Table rows ──────────────────────────────────────────────────────────────
  const tableRows = useMemo(
    () =>
      sorted
        .flatMap((b) =>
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

  // ── Filter options ──────────────────────────────────────────────────────────
  const availableYears = useMemo(
    () => Array.from(new Set(tableRows.map((r) => r.billing_period.slice(0, 4)))).sort().reverse(),
    [tableRows]
  );

  // Only show months that exist in the selected year (or all months if no year selected)
  const availableMonths = useMemo(() => {
    const source = filterYear
      ? tableRows.filter((r) => r.billing_period.slice(0, 4) === filterYear)
      : tableRows;
    return Array.from(new Set(source.map((r) => r.billing_period.slice(5, 7)))).sort();
  }, [tableRows, filterYear]);

  const filteredRows = useMemo(() => {
    return tableRows.filter((r) => {
      if (filterYear && r.billing_period.slice(0, 4) !== filterYear) return false;
      if (filterMonth && r.billing_period.slice(5, 7) !== filterMonth) return false;
      return true;
    });
  }, [tableRows, filterYear, filterMonth]);

  const isFiltered = filterYear !== "" || filterMonth !== "";

  // ── Category chart data ─────────────────────────────────────────────────────
  const activeCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const name of allItemNames) {
      cats.add(categories[name] ?? "Uncategorized");
    }
    return Array.from(cats).sort();
  }, [allItemNames, categories]);

  const chartData = useMemo(
    () =>
      sorted.map((b) => {
        const row: Record<string, number | string> = {
          period: formatPeriod(b.billing_period),
        };
        const catSums: Record<string, number> = {};
        let total = 0;
        for (const [name, amount] of Object.entries(b.overhead_details ?? {})) {
          const cat = categories[name] ?? "Uncategorized";
          catSums[cat] = (catSums[cat] ?? 0) + (amount as number);
          total += amount as number;
        }
        for (const cat of activeCategories) {
          row[cat] = parseFloat((catSums[cat] ?? 0).toFixed(2));
        }
        row["Total"] = parseFloat(total.toFixed(2));
        return row;
      }),
    [sorted, categories, activeCategories]
  );

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-700">Overhead / Fees ($)</h3>
        <button
          onClick={() => setShowDetails((v) => !v)}
          className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 transition-colors"
        >
          {showDetails ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide details
            </>
          ) : (
            <>
              <ChevronRight className="w-3.5 h-3.5" />
              Show details
            </>
          )}
        </button>
      </div>

      {/* Category trendline — visible when details are hidden */}
      {!showDetails && (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
            <Tooltip formatter={(v: number) => `$${v.toFixed(2)}`} />
            <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
            {activeCategories.map((cat, i) => (
              <Area
                key={cat}
                type="monotone"
                dataKey={cat}
                stackId="cats"
                stroke={categoryColor(cat, i)}
                fill={categoryColor(cat, i)}
                fillOpacity={0.65}
              />
            ))}
            <Line
              type="monotone"
              dataKey="Total"
              name="Total"
              stroke="#0f172a"
              strokeWidth={2}
              dot={false}
              strokeDasharray="4 2"
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}

      {/* Detail table — visible when showDetails is true */}
      {showDetails && (
        <div>
          {/* Filter bar */}
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <select
              value={filterYear}
              onChange={(e) => {
                setFilterYear(e.target.value);
                setFilterMonth(""); // reset month when year changes
              }}
              className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-700 outline-none focus:ring-1 focus:ring-blue-300"
            >
              <option value="">All years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <select
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-700 outline-none focus:ring-1 focus:ring-blue-300"
            >
              <option value="">All months</option>
              {availableMonths.map((m) => (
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
                  <th className="text-left px-3 py-2 text-slate-600 font-semibold border-b border-slate-200">
                    Name
                  </th>
                  <th className="text-left px-3 py-2 text-slate-600 font-semibold border-b border-slate-200 whitespace-nowrap">
                    Month Charged
                  </th>
                  <th className="text-right px-3 py-2 text-slate-600 font-semibold border-b border-slate-200 whitespace-nowrap">
                    Amount ($)
                  </th>
                  <th className="text-left px-3 py-2 text-slate-600 font-semibold border-b border-slate-200">
                    Category
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr
                    key={`${row.billing_period}-${row.item_name}-${idx}`}
                    className="hover:bg-slate-50 border-b border-slate-50 last:border-0"
                  >
                    {/* Name */}
                    <td className="px-3 py-1.5 text-slate-700 max-w-[260px]">
                      {row.item_name}
                    </td>
                    {/* Month */}
                    <td className="px-3 py-1.5 text-slate-500 whitespace-nowrap">
                      {formatPeriod(row.billing_period)}
                    </td>
                    {/* Amount */}
                    <td
                      className={`px-3 py-1.5 text-right whitespace-nowrap font-mono ${
                        row.amount < 0 ? "text-green-700" : "text-slate-700"
                      }`}
                    >
                      {row.amount < 0 ? "-" : ""}${Math.abs(row.amount).toFixed(2)}
                    </td>
                    {/* Category */}
                    <td className="px-3 py-1.5">
                      {editingIdx === idx ? (
                        <div className="flex items-center gap-1">
                          <input
                            ref={inputRef}
                            className="border border-blue-400 rounded px-1.5 py-0.5 text-xs w-44 outline-none focus:ring-1 focus:ring-blue-300"
                            value={editValue}
                            list="category-datalist"
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => {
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
                          onClick={() => {
                            setEditingIdx(idx);
                            setEditValue(row.category ?? "");
                          }}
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
                            <span className="text-slate-400 italic text-[11px]">
                              Uncategorized
                            </span>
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

          {/* Datalist for category autocomplete */}
          <datalist id="category-datalist">
            {Array.from(
              new Set([
                ...KNOWN_CATEGORIES,
                ...Object.values(categories).filter((v): v is string => !!v),
              ])
            ).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      )}
    </div>
  );
}
