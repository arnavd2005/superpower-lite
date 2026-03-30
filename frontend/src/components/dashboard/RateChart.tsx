"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { BillRecord } from "@/lib/types";
import { formatPeriod } from "@/lib/utils";

interface Props {
  bills: BillRecord[];
}

export default function RateChart({ bills }: Props) {
  const hasGranular = bills.some(
    (b) => b.electric_part_peak_rate != null || b.electric_off_peak_rate != null
  );

  const data = [...bills]
    .sort((a, b) => a.billing_period.localeCompare(b.billing_period))
    .map((b) => ({
      period: formatPeriod(b.billing_period),
      peak: b.electric_peak_rate ?? null,
      partPeak: b.electric_part_peak_rate ?? null,
      offPeak: b.electric_off_peak_rate ?? b.electric_non_peak_rate ?? null,
    }));

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <h3 className="text-sm font-semibold text-slate-700 mb-4">
        Electric Rates ($/kWh)
        <span className="ml-1.5 text-xs font-normal text-slate-400">SVCE generation + PG&amp;E delivery combined</span>
      </h3>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="period" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
          <Tooltip formatter={(v: number) => `$${v.toFixed(4)}`} />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
          <Line
            type="monotone"
            dataKey="peak"
            name="On-Peak Rate"
            stroke="#ef4444"
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
          />
          {hasGranular && (
            <Line
              type="monotone"
              dataKey="partPeak"
              name="Part-Peak Rate"
              stroke="#f97316"
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          )}
          <Line
            type="monotone"
            dataKey="offPeak"
            name={hasGranular ? "Off-Peak Rate" : "Non-Peak Rate"}
            stroke="#22c55e"
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
