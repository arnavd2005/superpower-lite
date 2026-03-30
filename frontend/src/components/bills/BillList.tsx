"use client";

import { useState, useCallback } from "react";
import { Trash2 } from "lucide-react";
import { BillRecord } from "@/lib/types";
import { deleteBill, bulkDeleteBills } from "@/lib/api";
import { formatCurrency, formatPeriod, computeTotalCost } from "@/lib/utils";

interface Props {
  bills: BillRecord[];
  onBillDeleted: (ids: number[]) => void;
}

export default function BillList({ bills, onBillDeleted }: Props) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const allSelected = bills.length > 0 && selected.size === bills.length;
  const someSelected = selected.size > 0 && !allSelected;

  const toggleAll = useCallback(() => {
    setSelected(allSelected ? new Set() : new Set(bills.map((b) => b.id)));
  }, [allSelected, bills]);

  const toggleOne = useCallback((id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const handleBulkDelete = useCallback(async () => {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} bill${selected.size > 1 ? "s" : ""}?`)) return;
    setDeleting(true);
    try {
      const ids = Array.from(selected);
      await bulkDeleteBills(ids);
      setSelected(new Set());
      onBillDeleted(ids);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }, [selected, onBillDeleted]);

  const handleDeleteOne = useCallback(
    async (id: number) => {
      if (!confirm("Delete this bill?")) return;
      try {
        await deleteBill(id);
        setSelected((prev) => { const n = new Set(prev); n.delete(id); return n; });
        onBillDeleted([id]);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Delete failed");
      }
    },
    [onBillDeleted]
  );

  if (bills.length === 0) {
    return (
      <p className="text-center text-slate-400 text-sm py-8">
        No bills uploaded yet.
      </p>
    );
  }

  return (
    <div>
      {/* Bulk actions bar */}
      <div className="flex items-center gap-3 mb-2 min-h-[28px]">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => { if (el) el.indeterminate = someSelected; }}
            onChange={toggleAll}
            className="w-3.5 h-3.5 rounded border-slate-300 accent-blue-600"
          />
          <span className="text-xs text-slate-500">
            {selected.size > 0 ? `${selected.size} selected` : "Select all"}
          </span>
        </label>

        {selected.size > 0 && (
          <button
            onClick={handleBulkDelete}
            disabled={deleting}
            className="ml-auto flex items-center gap-1.5 text-xs bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 rounded-lg px-2.5 py-1 transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3 h-3" />
            Delete {selected.size}
          </button>
        )}
      </div>

      {/* Bill rows */}
      <div className="space-y-1.5">
        {bills.map((bill) => {
          const total = computeTotalCost(bill);
          const isSelected = selected.has(bill.id);

          return (
            <div
              key={bill.id}
              className={`flex items-center gap-2.5 border rounded-lg px-3 py-2.5 transition-colors ${
                isSelected
                  ? "border-blue-300 bg-blue-50"
                  : "border-slate-200 bg-white hover:shadow-sm"
              }`}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleOne(bill.id)}
                className="w-3.5 h-3.5 rounded border-slate-300 accent-blue-600 flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800 text-sm">
                    {formatPeriod(bill.billing_period)}
                  </span>
                  <span className="text-xs text-slate-400 truncate">{bill.filename}</span>
                </div>
                <div className="flex gap-3 mt-0.5 text-xs text-slate-500">
                  {(bill.electric_peak_usage != null || bill.electric_non_peak_usage != null || bill.electric_off_peak_usage != null) && (
                    <span>
                      {(
                        (bill.electric_peak_usage ?? 0) +
                        (bill.electric_part_peak_usage ?? bill.electric_non_peak_usage ?? 0) +
                        (bill.electric_off_peak_usage ?? 0)
                      ).toFixed(0)} kWh
                    </span>
                  )}
                  {bill.gas_usage != null && (
                    <span>{bill.gas_usage.toFixed(1)} therms</span>
                  )}
                </div>
              </div>
              <span className="font-semibold text-slate-700 text-sm flex-shrink-0">
                {formatCurrency(total)}
              </span>
              <button
                onClick={() => handleDeleteOne(bill.id)}
                className="text-slate-300 hover:text-red-500 transition-colors flex-shrink-0"
                aria-label="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
