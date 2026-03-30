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

export default function GasChart({ bills }: Props) {
  const hasGranular = bills.some(
    (b) => b.gas_tier1_usage != null || b.gas_tier2_usage != null
  );

  const data = [...bills]
    .sort((a, b) => a.billing_period.localeCompare(b.billing_period))
    .map((b) => {
      const hasTierData = b.gas_tier1_usage != null || b.gas_tier2_usage != null;
      return {
        period: formatPeriod(b.billing_period),
        tier1: hasTierData ? (b.gas_tier1_usage ?? 0) : (b.gas_usage ?? 0),
        tier2: hasTierData ? (b.gas_tier2_usage ?? 0) : 0,
        tier1Rate: hasTierData ? (b.gas_tier1_rate ?? null) : (b.gas_rate ?? null),
        tier2Rate: hasTierData ? (b.gas_tier2_rate ?? null) : null,
      };
    });

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3">
      <h3 className="text-sm font-semibold text-slate-700 mb-3">Gas Usage &amp; Rate</h3>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="period" tick={{ fontSize: 11 }} />
          <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fontSize: 11 }}
            tickFormatter={(v) => `$${v}`}
          />
          <Tooltip />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
          <Bar yAxisId="left" dataKey="tier1" name="Tier 1 Therms" stackId="g" fill="#fb923c" />
          {hasGranular && (
            <Bar yAxisId="left" dataKey="tier2" name="Tier 2 Therms" stackId="g" fill="#ef4444" />
          )}
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="tier1Rate"
            name={hasGranular ? "Tier 1 $/Therm" : "$/Therm"}
            stroke="#16a34a"
            strokeWidth={2}
            dot={{ r: 2 }}
            connectNulls
          />
          {hasGranular && (
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="tier2Rate"
              name="Tier 2 $/Therm"
              stroke="#dc2626"
              strokeWidth={2}
              dot={{ r: 2 }}
              connectNulls
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
