"use client";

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
import { BillRecord } from "@/lib/types";
import { formatPeriod, computeElectricCost, computeGasCost } from "@/lib/utils";

interface Props {
  bills: BillRecord[];
}

export default function CostChart({ bills }: Props) {
  const data = [...bills]
    .sort((a, b) => a.billing_period.localeCompare(b.billing_period))
    .map((b) => ({
      period: formatPeriod(b.billing_period),
      total: b.total_amount != null ? parseFloat(b.total_amount.toFixed(2)) : null,
      electric: parseFloat(computeElectricCost(b).toFixed(2)),
      gas: parseFloat(computeGasCost(b).toFixed(2)),
    }));

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <h3 className="text-sm font-semibold text-slate-700 mb-4">Cost Breakdown ($)</h3>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="period" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
          <Tooltip formatter={(v: number) => (v != null ? `$${v.toFixed(2)}` : "—")} />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
          <Area
            type="monotone"
            dataKey="electric"
            name="Electric"
            stackId="1"
            stroke="#3b82f6"
            fill="#bfdbfe"
          />
          <Area
            type="monotone"
            dataKey="gas"
            name="Gas"
            stackId="1"
            stroke="#f97316"
            fill="#fed7aa"
          />
          <Line
            type="monotone"
            dataKey="total"
            name="Actual Total"
            stroke="#0f172a"
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
