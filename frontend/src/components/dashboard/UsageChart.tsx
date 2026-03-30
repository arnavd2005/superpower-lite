"use client";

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
import { BillRecord } from "@/lib/types";
import { formatPeriod } from "@/lib/utils";

interface Props {
  bills: BillRecord[];
}

export default function UsageChart({ bills }: Props) {
  const hasGranular = bills.some(
    (b) => b.electric_part_peak_usage != null || b.electric_off_peak_usage != null
  );

  const data = [...bills]
    .sort((a, b) => a.billing_period.localeCompare(b.billing_period))
    .map((b) => {
      const peak = b.electric_peak_usage ?? 0;
      const hasTOU = b.electric_part_peak_usage != null || b.electric_off_peak_usage != null;
      const partPeak = hasTOU ? (b.electric_part_peak_usage ?? 0) : 0;
      const offPeak = hasTOU
        ? (b.electric_off_peak_usage ?? 0)
        : (b.electric_non_peak_usage ?? 0);
      return {
        period: formatPeriod(b.billing_period),
        peak,
        partPeak,
        offPeak,
        total: peak + partPeak + offPeak,
      };
    });

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <h3 className="text-sm font-semibold text-slate-700 mb-4">Electric Usage (kWh)</h3>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="period" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="peak" name="Peak kWh" stackId="a" fill="#ef4444" />
          {hasGranular && (
            <Bar dataKey="partPeak" name="Part-Peak kWh" stackId="a" fill="#f97316" />
          )}
          <Bar dataKey="offPeak" name={hasGranular ? "Off-Peak kWh" : "Non-Peak kWh"} stackId="a" fill="#93c5fd" />
          <Line
            type="monotone"
            dataKey="total"
            name="Total kWh"
            stroke="#1d4ed8"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
