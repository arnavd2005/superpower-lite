"use client";

import { Trash2 } from "lucide-react";
import { BillRecord } from "@/lib/types";
import { formatCurrency, formatPeriod, computeTotalCost } from "@/lib/utils";

interface Props {
  bill: BillRecord;
  onDelete: (id: number) => void;
}

export default function BillCard({ bill, onDelete }: Props) {
  const total = computeTotalCost(bill);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between hover:shadow-sm transition-shadow">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800">
            {formatPeriod(bill.billing_period)}
          </span>
          <span className="text-xs text-slate-400 truncate">{bill.filename}</span>
        </div>
        <div className="flex gap-4 mt-1 text-xs text-slate-500">
          {bill.electric_peak_usage !== null && (
            <span>
              {(
                (bill.electric_peak_usage ?? 0) +
                (bill.electric_non_peak_usage ?? 0)
              ).toFixed(0)}{" "}
              kWh
            </span>
          )}
          {bill.gas_usage !== null && <span>{bill.gas_usage?.toFixed(1)} therms</span>}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="font-semibold text-slate-700">{formatCurrency(total)}</span>
        <button
          onClick={() => onDelete(bill.id)}
          className="text-slate-400 hover:text-red-500 transition-colors"
          aria-label="Delete bill"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
